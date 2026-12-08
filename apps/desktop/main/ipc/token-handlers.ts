import type { IpcMain } from 'electron';
import { countTokens, buildContextBudget, truncateMessages } from '../token-counter.ts';

export function registerTokenHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('count_tokens', (_e, { text, baseUrl }) => countTokens(text, baseUrl));
  ipcMain.handle('build_context_budget', (_e, { config, messages }) => buildContextBudget(config, messages));
  ipcMain.handle('truncate_messages', (_e, { messages, budget }) => truncateMessages(messages, budget));
}
