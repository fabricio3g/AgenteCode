import type { IpcMain } from 'electron';
import { getWeather } from '../live-data/weather.ts';
import { convertCurrency } from '../live-data/fx.ts';
import { getQuote } from '../live-data/quotes.ts';
import { geocodePlace } from '../live-data/geocode.ts';
import { toErrorMessage } from '../../shared/errors.ts';

/** Every live-data call answers `{ ok, data }` or `{ ok: false, error }`, never a rejection. */
function answer<A>(lookup: (args: A) => Promise<unknown>) {
  return async (_e: unknown, args: A) => {
    try {
      return { ok: true, data: await lookup(args ?? ({} as A)) };
    } catch (err: unknown) {
      return { ok: false, error: toErrorMessage(err) };
    }
  };
}

export function registerLiveDataHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('live_get_weather', answer((args: { location?: string }) => getWeather(String(args.location || ''))));
  ipcMain.handle('live_convert_currency', answer((args: { amount?: number; from?: string; to?: string }) =>
    convertCurrency({ amount: Number(args.amount), from: String(args.from || ''), to: String(args.to || '') })));
  // Used by create_map so a model can say "Victoria, Entre Rios" instead of hunting
  // for coordinates. Resolved here, at tool-execution time; the artifact stores plain
  // coordinates and still renders offline.
  ipcMain.handle('live_geocode_place', answer((args: { place?: string }) => geocodePlace(String(args.place || ''))));
  ipcMain.handle('live_get_quote', answer((args: { symbol?: string }) => getQuote(String(args.symbol || ''))));
}
