import type { IpcMain } from 'electron';
import {
  ingestDocument, readIngestedDocument, ingestText, ingestTextFast, queryDocuments,
  listRagDocuments, removeRagDocument, clearRagDocuments
} from '../rag-engine.ts';

export function registerRagHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('ingest_document', (_e, { payload }) => ingestDocument(payload));
  ipcMain.handle('read_ingested_document', (_e, { payload }) => readIngestedDocument(payload));
  ipcMain.handle('ingest_text', (_e, { payload }) => ingestText(payload));
  ipcMain.handle('ingest_text_fast', (_e, { payload }) => ingestTextFast(payload));
  ipcMain.handle('query_documents', (_e, { payload }) => queryDocuments(payload));
  ipcMain.handle('list_rag_documents', (_e, { payload }) => listRagDocuments(payload.chat_id));
  ipcMain.handle('remove_rag_document', (_e, { docId, payload }) => removeRagDocument(docId, payload.chat_id));
  ipcMain.handle('clear_rag_documents', (_e, { payload }) => clearRagDocuments(payload.chat_id));
}
