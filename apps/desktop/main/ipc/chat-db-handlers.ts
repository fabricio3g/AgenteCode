import type { IpcMain } from 'electron';
import { chatDatabase } from '../chat-db-client.ts';
import { clearRagDocuments } from '../rag-engine.ts';

/** Channel → the worker operation it forwards to and the payload fields it passes, in order. */
const FORWARDED: ReadonlyArray<readonly [channel: string, operation: string, ...fields: string[]]> = [
  ['chat_db_save_draft', 'saveChatDraft', 'chatId', 'draft', 'codeAgent', 'updatedAt', 'pendingPrompts'],
  ['chat_db_save_session', 'saveChatSession', 'session'],
  ['chat_db_load_all', 'loadAllChats'],
  ['chat_db_load_messages', 'loadChatMessages', 'chatId'],
  ['chat_db_search', 'searchChatMessages', 'query', 'chatIds'],
  ['chat_db_file_facts', 'loadChatFileFacts', 'chatIds'],
  ['chat_db_migrate', 'migrateFromLocalStorage', 'persistedState'],
  ['chat_db_load_folders', 'loadAllFolders'],
  ['chat_db_save_folder', 'saveFolder', 'folder'],
  ['chat_db_delete_folder', 'deleteFolder', 'folderId'],
  ['chat_db_load_code_projects', 'loadAllCodeProjects'],
  ['chat_db_save_code_project', 'saveCodeProject', 'project'],
  ['chat_db_delete_code_project', 'deleteCodeProject', 'projectId'],
  ['chat_db_load_characters', 'loadAllCharacters'],
  ['chat_db_save_character', 'saveCharacter', 'character'],
  ['chat_db_delete_character', 'deleteCharacter', 'characterId'],
  ['chat_db_load_personas', 'loadAllPersonas'],
  ['chat_db_save_persona', 'savePersona', 'persona'],
  ['chat_db_delete_persona', 'deletePersona', 'personaId'],
  ['chat_db_load_worlds', 'loadAllWorlds'],
  ['chat_db_save_world', 'saveWorld', 'world'],
  ['chat_db_delete_world', 'deleteWorld', 'worldId'],
];

export function registerChatDbHandlers(ipcMain: IpcMain): void {
  for (const [channel, operation, ...fields] of FORWARDED) {
    ipcMain.handle(channel, (_e, args: Record<string, unknown> = {}) =>
      chatDatabase.request(operation, ...fields.map((field) => args?.[field])));
  }
  ipcMain.handle('chat_db_delete', async (_e, { chatId }) => {
    await chatDatabase.request('deleteChatFromDb', chatId);
    clearRagDocuments(chatId).catch(() => {});
  });
}
