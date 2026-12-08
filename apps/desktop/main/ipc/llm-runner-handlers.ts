import type { IpcMain } from 'electron';
import { getMainWindow } from '../window-manager.ts';
import {
  startLlama, stopLlama, getSupervisorStatus, getRuntimeTelemetry,
  getRecommendedSettings, previewLocalModelCommand
} from '../llm-runner.ts';
import { getEmbeddingStatus } from '../embedding-state.ts';

export function registerLlmRunnerHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('start_llama', (_e, { config }) => startLlama(config, getMainWindow()));
  ipcMain.handle('stop_llama', () => stopLlama(getMainWindow()));
  ipcMain.handle('get_supervisor_status', () => getSupervisorStatus());
  ipcMain.handle('get_runtime_telemetry', () => getRuntimeTelemetry());
  ipcMain.handle('get_recommended_settings', (_e, { modelPath, userContext, userGpuLayers, runtimePath }) =>
    getRecommendedSettings(modelPath, userContext, userGpuLayers, runtimePath));
  ipcMain.handle('preview_local_model_command', (_e, { config }) => previewLocalModelCommand(config));

  ipcMain.handle('get_embedding_status', () => getEmbeddingStatus());
}
