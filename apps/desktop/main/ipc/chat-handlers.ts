import { BrowserWindow, type IpcMain } from 'electron';
import { getMainWindow } from '../window-manager.ts';
import { completeChatRequest, startChatStream, cancelChatStream } from '../chat-ipc.ts';

export function registerChatHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('chat_complete', (_e, args) => completeChatRequest(args));
  ipcMain.handle('chat_stream_start', (event, args) => startChatStream(args, BrowserWindow.fromWebContents(event.sender) ?? getMainWindow()));
  ipcMain.handle('chat_stream_cancel', (_e, args) => cancelChatStream(args));
}
