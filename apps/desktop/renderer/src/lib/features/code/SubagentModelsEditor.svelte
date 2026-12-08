<svelte:options runes={true} />

<!--
  The models subagents may run on. The agent creates each subagent for its
  task and picks one of these by reading the note under it.

  Laid out by the Laws of UX (lawsofux.com):
  - Jakob's law: a checkbox at the start of each row — any number of models
    can be on, and the agent only sees the ones that are. The one that runs
    when the agent picks none (the first one on) says "Default" in grey on
    its right edge; with none on, the conversation's model (the last row) does.
  - Chunking + proximity: a row is its name (left) and model (right, grey),
    the note under it; rows share one column on the dialog canvas, no card
    around them and no rules between them; the switch is a row of its own.
  - Hick + Occam: nothing but name, model and note; no headings repeating
    the dialog's own title, no live subagent cards in a settings view.
  - Postel: names are folded into shape as they are typed, never refused.
  - Zeigarnik: a row without a model stays on screen as a draft until it
    gets one or is removed — nothing disappears silently.
  - Fitts: the whole row opens it; Remove sits apart from Done.
  Changes save as they happen.
-->

<script lang="ts">
  import Checkbox from '$lib/components/ui/Checkbox.svelte';
  import { onDestroy, onMount, tick } from 'svelte';
  import { t } from 'svelte-i18n';
  import { Plus } from '$lib/icons';
  import { Button, Input, Switch, Textarea } from '$lib/components/ui';
  import { invoke } from '$lib/services/bridge';
  import ModelOverridePicker from '$lib/features/shared/ModelOverridePicker.svelte';
  import { shortModel } from '$lib/utils/format';
  import type { SubagentModelEntry, SubagentSettings } from '$shared/agente-protocol';
  import { modelName, settledName, typedName } from './subagent-models';

  let { onerror }: { onerror: (message: string) => void } = $props();

  type Row = SubagentModelEntry & { key: string };

  const MAIN = 'main';
  let rows = $state<Row[]>([]);
  let picks = $state(true);
  /**
   * Key of an explicitly named default (only older configs carry one), or
   * `null`: then the first model on runs when the agent picks none.
   */
  let defaultKey = $state<string | null>(null);
  /** An older config named the conversation's model as the default; kept as is. */
  let mainDefault = false;
  let editing = $state<string | null>(null);
  let loaded = $state(false);
  let saved = $state(false);
  let lastSaved = '';
  let saveTimer: ReturnType<typeof setTimeout> | null = null;

  const complete = $derived(rows.filter((row) => row.name && row.provider && row.model));
  /** The row that runs when the agent picks none — the core's `default_name` rule. */
  const fallbackKey = $derived(
    mainDefault ? null : (defaultKey && complete.find((row) => row.key === defaultKey && !row.disabled)?.key)
      ?? complete.find((row) => !row.disabled)?.key
      ?? null
  );

  onMount(async () => {
    try {
      const settings = await invoke<{ subagents?: SubagentSettings }>('agente_runtime_settings');
      const current = settings?.subagents ?? {};
      rows = (current.models ?? []).map((entry) => ({ ...entry, provider: entry.provider.replace(/^desktop-/, ''), key: crypto.randomUUID() }));
      picks = current.orchestrator_picks ?? true;
      const defaultRow = current.default_model ? rows.find((row) => row.name === current.default_model) : undefined;
      defaultKey = defaultRow ? defaultRow.key : null;
      mainDefault = current.default_model === MAIN;
      lastSaved = snapshot();
      loaded = true;
    } catch (cause) {
      onerror(String(cause));
    }
  });

  function hasUnsettledConfiguredRows(): boolean {
    const configured = rows.filter((row) => row.provider && row.model);
    const seen = new Set<string>();
    for (const row of configured) {
      if (!row.name || row.name === MAIN || !/^[a-z0-9._-]+$/.test(row.name)) return true;
      if (seen.has(row.name)) return true;
      seen.add(row.name);
    }
    return false;
  }

  /** What would be saved: complete rows (off ones flagged), and a named default only while it is on. */
  function snapshot(): string {
    const models = complete.map(({ key: _key, ...entry }) => ({ ...entry, use_for: entry.use_for?.trim() || undefined, disabled: entry.disabled || undefined }));
    const defaultRow = defaultKey ? complete.find((row) => row.key === defaultKey && !row.disabled) : undefined;
    return JSON.stringify({ orchestrator_picks: picks ? undefined : false, models, default_model: mainDefault ? MAIN : defaultRow?.name });
  }

  async function saveSnapshot(next: string, notifyError = true): Promise<void> {
    try {
      await invoke('agente_subagent_settings', JSON.parse(next) as Record<string, unknown>);
      lastSaved = next;
      saved = true;
    } catch (cause) {
      if (notifyError) onerror(String(cause));
    }
  }

  $effect(() => {
    if (!loaded) return;
    if (hasUnsettledConfiguredRows()) return;
    const next = snapshot();
    if (next === lastSaved) return;
    saved = false;
    const timer = setTimeout(() => {
      if (saveTimer === timer) saveTimer = null;
      void saveSnapshot(next);
    }, 400);
    saveTimer = timer;
    return () => {
      clearTimeout(timer);
      if (saveTimer === timer) saveTimer = null;
    };
  });

  onDestroy(() => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (!loaded) return;
    if (editing) {
      const idx = rows.findIndex((row) => row.key === editing);
      if (idx >= 0) settle(idx);
    }
    if (hasUnsettledConfiguredRows()) return;
    const next = snapshot();
    if (next !== lastSaved) {
      lastSaved = next;
      void saveSnapshot(next, false);
    }
  });

  async function add() {
    const row: Row = { key: crypto.randomUUID(), name: '', provider: '', model: '', use_for: '' };
    rows.push(row);
    editing = row.key;
    await tick();
    document.querySelector<HTMLElement>(`[data-model-row="${row.key}"] .model-trigger`)?.click();
  }

  function choose(index: number, pin: { provider: string; model: string; thinking?: string } | undefined) {
    const row = rows[index]!;
    row.provider = pin?.provider ?? '';
    row.model = pin?.model ?? '';
    row.thinking = pin?.thinking;
    if (!row.name && row.model) row.name = modelName(row.model, rows, index);
  }

  function settle(index: number) {
    const row = rows[index]!;
    row.name = settledName(rows, index);
  }

  /** Mirrors the core's `set_enabled`: a named default switched off is dropped. */
  function setOn(row: Row, on: boolean) {
    row.disabled = !on;
    if (!on && defaultKey === row.key) defaultKey = null;
  }

  function remove(row: Row) {
    rows = rows.filter((item) => item.key !== row.key);
    if (defaultKey === row.key) defaultKey = null;
    if (editing === row.key) editing = null;
  }

  function modelLabel(row: Row): string {
    return shortModel(row.model);
  }
</script>

<div class="editor-root">
  <!-- One column on the dialog's canvas: no card around the list, no rules
       between rows, no second card for the switch. A checked box is a model
       the agent may use; the grey "Default" says which runs when it picks none. -->
  <div class="rows">
    {#each rows as row, index (row.key)}
      {@const isDefault = fallbackKey === row.key}
      <div class="row" data-model-row={row.key} class:is-editing={editing === row.key} class:is-off={row.disabled}>
        <Checkbox
          class="check ui-local-45920442"
          checked={!row.disabled}
          disabled={!row.model || !row.name}
          aria-label={$t('code.project.agents.toggle', { values: { name: row.name || '—' } })}
          onchange={(event) => setOn(row, (event.currentTarget as HTMLInputElement).checked)}
        />
        {#if editing === row.key}
          <div class="form">
            <div class="form-line">
              <label class="field name-field">
                <span>{$t('code.project.agents.name')}</span>
                <Input value={row.name} oninput={(event) => (row.name = typedName((event.currentTarget as HTMLInputElement).value))} onblur={() => settle(index)} />
              </label>
              <div class="field model-field">
                <span>{$t('code.project.agents.model')}</span>
                <ModelOverridePicker compact placeholder={$t('code.project.agents.chooseModel')} value={row.provider && row.model ? { provider: row.provider, model: row.model, thinking: row.thinking } : undefined} onchange={(pin) => choose(index, pin)} />
              </div>
            </div>
            <label class="field">
              <span>{$t('code.project.agents.useFor')}</span>
              <Textarea rows={2} bind:value={row.use_for} placeholder={$t('code.project.agents.useForPlaceholder')} />
            </label>
            <div class="form-actions">
              <Button size="sm" variant="secondary" onclick={() => { settle(index); editing = null; }}>{$t('code.project.agents.done')}</Button>
              <Button size="sm" variant="ghost" class="remove" onclick={() => remove(row)}>{$t('code.project.agents.remove')}</Button>
            </div>
          </div>
        {:else}
          <Button variant="plain" type="button" class="entry ui-local-45920442" onclick={() => (editing = row.key)} aria-label={$t('code.project.agents.edit', { values: { name: row.name || $t('code.project.agents.chooseModel') } })}>
            <span class="entry-head">
              <span class="entry-name" class:is-draft={!row.name}>{row.name || $t('code.project.agents.draft')}</span>
              {#if row.model}
                <span class="entry-model" title={`${row.provider} · ${row.model}`}>{modelLabel(row)}{#if row.model.endsWith(':free')}{' · '}{$t('code.project.agents.free')}{/if}{#if isDefault}{' · '}{$t('code.project.agents.defaultChip')}{/if}</span>
              {/if}
            </span>
            {#if !row.model}
              <span class="entry-note is-draft">{$t('code.project.agents.needsModel')}</span>
            {:else}
              <span class="entry-note" class:is-empty={!row.use_for?.trim()}>{row.use_for?.trim() || $t('code.project.agents.noNote')}</span>
            {/if}
          </Button>
        {/if}
      </div>
    {/each}

    <!-- The conversation's own model: always there, always available to the
         agent, and what runs when no model is on. Not a choice, so no box. -->
    <div class="row main-row">
      <span class="check-slot" aria-hidden="true"></span>
      <span class="entry">
        <span class="entry-head">
          <span class="entry-name">{$t('code.project.agents.mainModel')}</span>
          {#if fallbackKey === null}<span class="entry-model">{$t('code.project.agents.defaultChip')}</span>{/if}
        </span>
        <span class="entry-note is-empty">{fallbackKey === null ? $t('code.project.agents.mainModelFallback') : $t('code.project.agents.mainModelHint')}</span>
      </span>
    </div>
  </div>

  <div class="add">
    <Button variant="plain" type="button" class="add-row ui-local-45920442" onclick={add}><Plus class="size-3.5" />{$t('code.project.agents.add')}</Button>
    <span class="save-state" role="status" aria-live="polite">{saved ? $t('code.project.settings.saved') : ''}</span>
  </div>

  <label class="switch-row">
    <span class="switch-text">
      <span class="switch-title">{$t('code.project.agents.picks')}</span>
      <span class="switch-hint">{picks ? $t('code.project.agents.picksOn') : $t('code.project.agents.picksOff')}</span>
    </span>
    <Switch label={$t('code.project.agents.picks')} bind:checked={picks} />
  </label>
</div>

<style>
  /* Rows hang from one left edge: checkbox column, then name/note. Hover is
     the only surface a row gets. */
  .editor-root { display: grid; gap: 0.25rem; padding: 0.25rem 0 0.5rem; }
  .rows { display: grid; gap: 0.125rem; }
  .row { display: grid; grid-template-columns: 2rem minmax(0, 1fr); align-items: start; border-radius: var(--float-row-radius, 0.5rem); transition: background-color var(--motion-instant) var(--motion-ease); }
  .row:not(.is-editing):hover { background: var(--float-row-hover); }
  :global(.check.ui-local-45920442){ justify-self: center; margin-top: 0.8rem; width: 0.95rem; height: 0.95rem; accent-color: var(--brand-accent); cursor: pointer; }
  :global(.check.ui-local-45920442:disabled){ cursor: default; opacity: 0.35; }
  /* A model switched off stays readable but steps back: grey name, no note ink. */
  .row.is-off .entry-name { color: var(--muted-foreground); font-weight: 500; }
  .row.is-off .entry-note { color: var(--muted-foreground); }

  .entry , :global(.entry.ui-local-45920442){ display: grid; width: 100%; min-width: 0; gap: 0.125rem; padding: 0.5rem 0.625rem 0.5rem 0; text-align: left; cursor: pointer; }
  .entry-head { display: flex; min-width: 0; align-items: baseline; gap: 0.75rem; }
  .entry-name { font-size: var(--text-sm); font-weight: 550; color: var(--foreground); }
  .entry-name.is-draft { color: var(--muted-foreground); font-weight: 500; }
  /* The model sits hard right, grey: it is a value, not a heading. */
  .entry-model { margin-left: auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--text-xs); color: var(--muted-foreground); font-variant-numeric: tabular-nums; }
  .entry-note { max-width: 64ch; font-size: var(--text-xs); line-height: 1.5; color: var(--text-secondary, var(--muted-foreground)); }
  .entry-note.is-empty { color: var(--muted-foreground); }
  .entry-note.is-draft { color: var(--warning, var(--muted-foreground)); }
  .main-row:hover { background: none; }
  .check-slot { width: 0.95rem; }

  /* Editing: the fields take the row's text column, straight on the canvas. */
  .form { display: grid; gap: 0.75rem; padding: 0.375rem 0.625rem 0.75rem 0; }
  .form-line { display: grid; grid-template-columns: minmax(0, 11rem) minmax(0, 1fr); gap: 0.75rem; }
  .field { display: grid; gap: 0.25rem; min-width: 0; }
  .field > span { font-size: var(--text-xs); color: var(--muted-foreground); }
  .model-field :global(.picker.is-compact) { justify-content: flex-start; }
  .form-actions { display: flex; align-items: center; }
  .form-actions :global(.remove) { margin-left: auto; color: var(--muted-foreground); }
  .form-actions :global(.remove:hover) { color: var(--error); }

  .add { display: flex; align-items: center; justify-content: space-between; }
  :global(.add-row.ui-local-45920442){ display: inline-flex; align-items: center; gap: 0.5rem; height: 2rem; padding: 0 0.625rem 0 0.5rem; border-radius: var(--float-row-radius, 0.5rem); color: var(--muted-foreground); font-size: var(--text-sm); transition: background-color var(--motion-instant) var(--motion-ease), color var(--motion-instant) var(--motion-ease); }
  :global(.add-row.ui-local-45920442:hover), :global(.add-row.ui-local-45920442:focus-visible){ background: var(--float-row-hover); color: var(--foreground); }
  .save-state { padding-right: 0.625rem; font-size: var(--text-xs); color: var(--muted-foreground); }

  /* The switch is one more row, set apart by space rather than a frame. */
  .switch-row { display: flex; align-items: center; gap: 1rem; margin-top: 0.75rem; padding: 0.5rem 0.625rem 0.5rem 2rem; border-radius: var(--float-row-radius, 0.5rem); cursor: pointer; }
  .switch-row:hover { background: var(--float-row-hover); }
  .switch-text { display: grid; min-width: 0; flex: 1; gap: 0.125rem; }
  .switch-title { font-size: var(--text-sm); font-weight: 550; color: var(--foreground); }
  .switch-hint { font-size: var(--text-xs); line-height: 1.45; color: var(--muted-foreground); }

  @media (max-width: 560px) { .form-line { grid-template-columns: minmax(0, 1fr); } }
</style>
