import { ipcMain, shell } from 'electron';
import { getMainWindow, requestMainWindowClose, setActiveWorkState } from './window-manager.ts';
import { panelOpenTab as createWebviewerWindow } from './browser-panel.ts';
import { loadConfig } from './config.ts';
import { launchConfigFromSaved } from '../shared/local-launch.ts';
import { startLlama } from './llm-runner.ts';
import { initTts, generateTtsStream, cancelTtsStream, onWorkerMessage } from './voice/audiocpp-tts.ts';
import { registerVoiceModelHandlers } from './voice/voice-model-handlers.ts';
import { restorePersistedJobs, setAutoLoadHandler } from './model-download.ts';
import { webSearch } from './search-engine.ts';
import { searchHfModels, hfRepoGguf, fetchHfReadme } from './hf-models.ts';
import { scrapeUrlStructured } from './web-scraper.ts';
import { fetchLinkPreview, disposeLinkPreview } from './link-preview.ts';
import { crawlWeb } from './web-crawler.ts';
import { getAggregatorCatalog, probeAggregatorEngines } from './search-providers/aggregator.ts';
import { resolveApiKey } from './provider-auth.ts';
import { resolveProvider } from './providers/registry.ts';
import { registerWindowHandlers } from './ipc/window-handlers.ts';
import { registerConfigHandlers } from './ipc/config-handlers.ts';
import { registerAppCapabilityHandlers } from './ipc/app-capability-handlers.ts';
import { registerRuntimeHandlers } from './ipc/runtime-handlers.ts';
import { registerTtsHandlers } from './ipc/tts-handlers.ts';
import { registerSttHandlers } from './ipc/stt-handlers.ts';
import { registerEngineHandlers } from './ipc/engine-handlers.ts';
import { registerInstanceHandlers } from './ipc/instance-handlers.ts';
import { registerWhisperHandlers } from './ipc/whisper-handlers.ts';
import { registerProviderHandlers } from './ipc/provider-handlers.ts';
import { invalidateProviderDiscovery } from './agente/thinking.ts';
import { registerChatHandlers } from './ipc/chat-handlers.ts';
import { registerChatDbHandlers } from './ipc/chat-db-handlers.ts';
import { registerFilesHandlers } from './ipc/files-handlers.ts';
import { registerTokenHandlers } from './ipc/token-handlers.ts';
import { registerDownloadHandlers } from './ipc/download-handlers.ts';
import { registerRagHandlers } from './ipc/rag-handlers.ts';
import { registerSearchHandlers } from './ipc/search-handlers.ts';
import { registerLiveDataHandlers } from './ipc/live-data-handlers.ts';
import { registerModelManagementHandlers } from './ipc/model-handlers.ts';
import { registerLlmRunnerHandlers } from './ipc/llm-runner-handlers.ts';
import { registerWorkspaceHandlers } from './ipc/workspace-handlers.ts';
import { registerToolingHandlers } from './ipc/tooling-handlers.ts';
import { registerBrowserAgentHandlers } from './ipc/browser-agent-handlers.ts';
import { registerCodeWorkspaceHandlers, disposeCodeWorkspace } from './ipc/code-workspace-handlers.ts';
import { registerAgenteHandlers, disposeAgenteSessions as disposeAllAgenteSessions } from './ipc/agente-handlers.ts';
import { registerBrowserChat, stopBrowserChat } from './agente/browser-chat.ts';
import { registerDesignHandlers } from './ipc/design-handlers.ts';
import { registerDesignReferenceHandlers } from './ipc/design-reference-handlers.ts';
import { registerComputerHandlers } from './computer/desktop.ts';
import { createLogger } from './utils/logger.ts';
import { toErrorMessage } from '../shared/errors.ts';

const log = createLogger('[IPC]');

export function registerIpcHandlers() {
  // Window controls, provider models, search and TTS take their dependencies
  // as arguments so smoke and unit tests can hand in fakes; every other module
  // imports its own.
  registerWindowHandlers({ ipcMain, getMainWindow, requestMainWindowClose, setActiveWorkState });
  registerProviderHandlers({ ipcMain, resolveProvider, resolveApiKey, onModelsRefreshed: invalidateProviderDiscovery });
  registerSearchHandlers({
    ipcMain,
    shell,
    getMainWindow,
    webSearch,
    searchHfModels,
    hfRepoGguf,
    fetchHfReadme,
    createWebviewerWindow,
    scrapeUrlStructured,
    fetchLinkPreview,
    crawlWeb,
    getAggregatorCatalog,
    probeAggregatorEngines,
    toErrorMessage,
  });
  registerTtsHandlers({
    ipcMain,
    getMainWindow,
    initTts,
    generateTtsStream,
    cancelTtsStream,
    onWorkerMessage,
    logger: (message, ...args) => log.info(message, ...args),
  });

  // Downloads: jobs persisted by a previous session come back as `interrupted`
  // and resume from their .part on demand. "Download & load when ready" starts
  // through the same mapping as every other load (shared/local-launch.ts); a new
  // file has no saved settings, so it keeps only the app-wide ones (engine,
  // slots, address) and llama.cpp's --fit sizes the rest.
  restorePersistedJobs();
  setAutoLoadHandler((modelPath) => {
    void startLlama(launchConfigFromSaved(loadConfig().llm?.local as Record<string, unknown> | undefined, modelPath), getMainWindow())
      .catch((err) => {
        console.warn('[downloads] auto-load failed:', err);
      });
  });

  for (const register of [
    registerAppCapabilityHandlers,
    registerConfigHandlers,
    registerModelManagementHandlers,
    registerLlmRunnerHandlers,
    registerRuntimeHandlers,
    registerVoiceModelHandlers,
    registerEngineHandlers,
    registerInstanceHandlers,
    registerSttHandlers,
    registerWhisperHandlers,
    registerChatHandlers,
    registerChatDbHandlers,
    registerFilesHandlers,
    registerTokenHandlers,
    registerDownloadHandlers,
    registerRagHandlers,
    registerLiveDataHandlers,
    registerWorkspaceHandlers,
    registerBrowserAgentHandlers,
    registerComputerHandlers,
    registerCodeWorkspaceHandlers,
    registerToolingHandlers,
    registerAgenteHandlers,
    registerDesignHandlers,
    registerDesignReferenceHandlers,
  ]) register(ipcMain);

  // The extension's side panel, answered with Home turns.
  registerBrowserChat(ipcMain, getMainWindow);
}

export { disposeAllAgenteSessions, disposeCodeWorkspace, disposeLinkPreview, stopBrowserChat };
