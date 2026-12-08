import type { IpcMain } from 'electron';
import { listRuntimeDevices } from '../runtime-config-resolver.ts';
import { getMainWindow } from '../window-manager.ts';
import { getInstalledRuntimes, deleteRuntimeBinary } from '../llm-runner.ts';
import { downloadRuntime } from '../runtime-download.ts';

export function registerRuntimeHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('get_installed_runtimes', () => getInstalledRuntimes());
  ipcMain.handle('runtime_devices', (_e, { runtimePath } = {}) => listRuntimeDevices(typeof runtimePath === 'string' ? runtimePath : null));
  ipcMain.handle('delete_runtime_binary', (_e, { path }) => deleteRuntimeBinary(path));
  ipcMain.handle('download_runtime', (_e, { payload }) => downloadRuntime(payload, getMainWindow()));
}
