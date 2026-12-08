import type { ToolContext, ToolResult } from '$lib/services/agent-types';
import { readWorkspaceFile, writeWorkspaceFile, deleteWorkspaceFile } from '$lib/services/files';
import { isWorkspace, normPath, getWsFiles, upsertWsFile, readWsText, globToRegex } from '$lib/services/agent-workspace';
import { buildPreviewHtml } from '$lib/services/agent-content';
import { ok, fail } from '$lib/services/agent-tool-result';

const readText = (path: string, ctx: ToolContext) => readWsText(path, ctx, readWorkspaceFile);

export async function handleReadFile(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const path = normPath(args.path);
  if (!path) return fail('Missing path');
  if (isWorkspace(ctx)) {
    try {
      const content = await readText(path, ctx);
      const offset = Number(args.offset) || 0;
      const limit = Number(args.limit) || 0;
      const lines = content.split('\n');
      const totalLines = lines.length;

      if (offset > 0 || limit > 0) {
        const startLine = Math.max(0, (offset || 1) - 1);
        const endLine = limit > 0 ? Math.min(startLine + limit, totalLines) : totalLines;
        const sliced = lines.slice(startLine, endLine).join('\n');
        const note = endLine < totalLines ? `\n\n[Showing lines ${startLine + 1}-${endLine} of ${totalLines}. Use offset=${endLine + 1} to continue.]` : '';
        return ok({ path, content: sliced + note, size: content.length, totalLines, startLine: startLine + 1, endLine });
      }

      // Truncate large files at ~32KB
      const MAX_BYTES = 32000;
      if (content.length > MAX_BYTES) {
        const truncated = content.slice(0, MAX_BYTES);
        return ok({ path, content: truncated + `\n\n[File is ${content.length} bytes, showing first ${MAX_BYTES} bytes. Use offset/limit to read more.]`, size: content.length, truncated: true });
      }

      return ok({ path, content, size: content.length, totalLines });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return fail(message);
    }
  }
  if (!(path in ctx.files)) return fail(`File not found: ${path}`);
  return ok({ path, content: ctx.files[path], size: ctx.files[path].length });
}

export async function handleWriteFile(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const path = normPath(args.path);
  const content = String(args.content || '');
  const mode = String(args.mode || 'overwrite');
  if (!path) return fail('Missing path');
  if (isWorkspace(ctx)) {
    if (!ctx.workspaceRoot) return fail('No workspace root');
    let finalContent = content;
    if (mode === 'append') {
      try { finalContent = (await readText(path, ctx)) + '\n' + content; } catch { /* new file */ }
    }
    const existed = getWsFiles(ctx).some((file) => file.path === path);
    await writeWorkspaceFile(ctx.workspaceRoot, path, finalContent);
    ctx.files[path] = finalContent;
    upsertWsFile(ctx, path, finalContent.length);
    return ok({ path, size: finalContent.length, mode }, { [existed ? 'modifiedFiles' : 'createdFiles']: [path] });
  }
  const existed = path in ctx.files;
  if (mode === 'create' && existed) return fail(`File already exists: ${path}. Use mode overwrite.`);
  ctx.files[path] = mode === 'append' && existed ? ctx.files[path] + '\n' + content : content;
  return ok({ path, size: ctx.files[path].length, mode }, { [existed ? 'modifiedFiles' : 'createdFiles']: [path] });
}

export async function handleDeleteFile(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const path = normPath(args.path);
  if (!path) return fail('Missing path');
  if (isWorkspace(ctx)) {
    if (!ctx.workspaceRoot) return fail('No workspace root');
    await deleteWorkspaceFile(ctx.workspaceRoot, path);
    delete ctx.files[path];
    if (ctx.workspaceFiles) ctx.workspaceFiles = ctx.workspaceFiles.filter((file) => file.path !== path);
    return ok({ path }, { deletedFiles: [path] });
  }
  if (!(path in ctx.files)) return fail(`File not found: ${path}`);
  delete ctx.files[path];
  return ok({ path }, { deletedFiles: [path] });
}

export async function handleEditFile(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const path = normPath(args.path);
  const edits = Array.isArray(args.edits) ? args.edits : [];
  if (!path) return fail('Missing path');
  if (edits.length === 0) return fail('Missing edits array');
  if (!isWorkspace(ctx)) return fail('edit_file is only available in workspace mode');
  if (!ctx.workspaceRoot) return fail('No workspace root');

  try {
    let currentContent = await readText(path, ctx);

    // Apply each edit against the current content in reverse order (so offsets stay valid)
    let appliedCount = 0;
    let lastContent = currentContent;
    for (let i = edits.length - 1; i >= 0; i--) {
      const edit = edits[i];
      if (typeof edit.oldText !== 'string' || typeof edit.newText !== 'string') {
        return fail(`Edit ${i}: oldText and newText must be strings`);
      }
      const idx = lastContent.indexOf(edit.oldText);
      if (idx === -1) {
        return fail(`Edit ${i}: Could not find text in ${path}. The oldText must match exactly including whitespace and newlines.`);
      }
      const beforeIdx = lastContent.indexOf(edit.oldText, idx + 1);
      if (beforeIdx !== -1) {
        return fail(`Edit ${i}: Found multiple occurrences of the text in ${path}. The oldText must be unique.`);
      }
      lastContent = lastContent.slice(0, idx) + edit.newText + lastContent.slice(idx + edit.oldText.length);
      appliedCount++;
    }

    // Write back to workspace
    await writeWorkspaceFile(ctx.workspaceRoot, path, lastContent);
    ctx.files[path] = lastContent;
    upsertWsFile(ctx, path, lastContent.length);

    // Compute simple line diff stats
    const oldLines = currentContent.split('\n');
    const newLines = lastContent.split('\n');
    let additions = 0;
    let deletions = 0;
    for (const line of newLines) {
      if (!oldLines.includes(line)) additions++;
    }
    for (const line of oldLines) {
      if (!newLines.includes(line)) deletions++;
    }

    return ok(
      { path, replacements: appliedCount, additions, deletions },
      {
        modifiedFiles: [path],
        diffStats: [{
          path,
          kind: 'modified',
          additions,
          deletions,
          before: currentContent,
          after: lastContent
        }]
      }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return fail(message);
  }
}

export function handleListFiles(args: Record<string, unknown>, ctx: ToolContext): ToolResult {
  if (isWorkspace(ctx)) {
    let files = [...getWsFiles(ctx)];
    const pattern = String(args.pattern || '');
    if (pattern) { const re = globToRegex(pattern); files = files.filter((file) => re.test(file.path)); }
    files.sort((a, b) => a.path.localeCompare(b.path));
    return ok({ files: files.map((file) => ({ path: file.path, size: file.size, type: file.type })), count: files.length });
  }
  let paths = Object.keys(ctx.files).filter((path) => !path.startsWith('__')).sort();
  const pattern = String(args.pattern || '');
  if (pattern) { const re = globToRegex(pattern); paths = paths.filter((path) => re.test(path)); }
  return ok({ files: paths.map((path) => ({ path, size: ctx.files[path].length, type: path.split('.').pop() || 'unknown' })), count: paths.length });
}

export async function handleSearchFiles(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const query = String(args.query || '');
  if (!query) return fail('query required');
  const caseSensitive = args.caseSensitive === true;
  const maxResults = Number(args.maxResults) || 50;
  const pathFilter = String(args.path || '');
  const re = new RegExp(query, caseSensitive ? 'g' : 'gi');
  const targets = isWorkspace(ctx)
    ? getWsFiles(ctx).map((file) => file.path)
    : Object.keys(ctx.files).filter((path) => !path.startsWith('__'));
  const filteredTargets = pathFilter ? targets.filter((t) => t.startsWith(pathFilter)) : targets;
  const results: Array<{ file: string; line: number; content: string }> = [];
  for (const file of filteredTargets.slice(0, 200)) {
    if (results.length >= maxResults) break;
    ctx.signal?.throwIfAborted?.();
    try {
      const content = isWorkspace(ctx) ? await readText(file, ctx) : ctx.files[file];
      const lines = content.split('\n');
      lines.forEach((line, index) => {
        if (results.length >= maxResults) return;
        re.lastIndex = 0;
        if (re.test(line)) results.push({ file, line: index + 1, content: line.trim().slice(0, 300) });
      });
    } catch {
      // skip file
    }
  }
  return ok({ query, results: results.slice(0, maxResults), totalMatches: results.length, truncated: results.length >= maxResults });
}

export function handlePreviewProject(args: Record<string, unknown>, files: Record<string, string>): ToolResult {
  const entry = String(args.entryPoint || 'index.html');
  const html = buildPreviewHtml(files, entry);
  if (!html) {
    return ok({ message: 'No HTML entry point found', files: Object.keys(files).filter((file) => !file.startsWith('__')) });
  }
  files['__preview__.html'] = html;
  /*
   * Publishing the preview is what makes the site reachable from the chat. The
   * scoped artifact collector only builds artifacts from results that carry a
   * manifest + created files, and neither write_file nor this tool used to
   * provide one — so a finished website lived only in the run's in-memory file
   * map and disappeared from the transcript when the run ended.
   */
  const siteFiles = Object.keys(files).filter((path) => !path.startsWith('__'));
  const entryPath = files[entry] !== undefined
    ? entry
    : (files['index.html'] !== undefined ? 'index.html' : siteFiles.find((path) => /\.html?$/i.test(path)));
  return ok(
    { preview: true, entryPoint: entryPath ?? entry },
    {
      createdFiles: siteFiles,
      artifactManifest: {
        schemaVersion: 1,
        kind: 'web',
        presentation: 'web',
        ...(entryPath ? { entryPath } : {}),
        status: 'ready'
      }
    }
  );
}
