import type { ArtifactManifest } from '$lib/types/chat';
import type { ToolContext, ToolResult } from '$lib/services/agent-types';
import { liveConvertCurrency, liveGetQuote, liveGetWeather } from '$lib/services/live-data';
import { handleCreateInfoCard } from '$lib/services/agent-tool-artifacts';
import { ok, fail, failFromError } from '$lib/services/agent-tool-result';

/*
 * These tools render as info cards, so they declare that themselves. They used to
 * publish an artifact inline via `buildArtifactFromContext(ctx)` — which read a
 * manifest off the shared context and so inherited whatever the previous artifact
 * tool left there, occasionally publishing a weather card as a chart. The tool loop
 * publishes from the returned result a moment later, so the inline call was
 * redundant as well as wrong.
 */
const INFO_CARD_MANIFEST = (entryPath: string): ArtifactManifest => ({
  schemaVersion: 1,
  kind: 'info_card',
  presentation: 'inline',
  entryPath,
  status: 'ready'
});

function writeChip(
  ctx: ToolContext,
  title: string,
  rows: Array<{ label: string; value: string }>,
  footer: string,
  accent: string,
  path: string
): ToolResult {
  return handleCreateInfoCard({
    args: { title, rows, footer, accent, path },
    ctx,
    normPath: (v) => String(v || path),
    ok,
    fail
  });
}

export async function handleGetWeather(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  try {
    const location = String(args.location || args.query || '').trim();
    if (!location) return fail('Missing location');
    const data = await liveGetWeather(location);
    const chip = writeChip(
      ctx,
      data.place || location,
      data.rows || [],
      `${data.source}${data.asOf ? ` · ${data.asOf}` : ''}`,
      'sky',
      'weather-card.json'
    );
    if (!chip.success) return chip;
    return ok(
      { ...data, chip: true },
      { createdFiles: ['weather-card.json'], artifactManifest: INFO_CARD_MANIFEST('weather-card.json') }
    );
  } catch (err: unknown) {
    return failFromError(err);
  }
}

export async function handleConvertCurrency(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  try {
    const amount = Number(args.amount);
    const from = String(args.from || args.source || '').trim();
    const to = String(args.to || args.target || '').trim();
    if (!Number.isFinite(amount)) return fail('Missing or invalid amount');
    if (!from || !to) return fail('Missing from/to currency codes (e.g. USD, EUR)');
    const data = await liveConvertCurrency(amount, from, to);
    const chip = writeChip(
      ctx,
      `${data.amount} ${data.from} → ${data.to}`,
      data.rows || [],
      data.source + (data.date ? ` · ${data.date}` : ''),
      'green',
      'fx-card.json'
    );
    if (!chip.success) return chip;
    return ok(
      { ...data, chip: true },
      { createdFiles: ['fx-card.json'], artifactManifest: INFO_CARD_MANIFEST('fx-card.json') }
    );
  } catch (err: unknown) {
    return failFromError(err);
  }
}

export async function handleGetQuote(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  try {
    const symbol = String(args.symbol || args.ticker || '').trim();
    if (!symbol) return fail('Missing symbol (e.g. AAPL, BTC)');
    const data = await liveGetQuote(symbol);
    const chip = writeChip(
      ctx,
      `${data.symbol} quote`,
      data.rows || [],
      data.source,
      'green',
      'quote-card.json'
    );
    if (!chip.success) return chip;
    return ok(
      { ...data, chip: true },
      { createdFiles: ['quote-card.json'], artifactManifest: INFO_CARD_MANIFEST('quote-card.json') }
    );
  } catch (err: unknown) {
    return failFromError(err);
  }
}
