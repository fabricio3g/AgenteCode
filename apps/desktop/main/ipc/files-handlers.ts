import { shell, type IpcMain } from 'electron';
import { storedPathIn } from '../attachment-store.ts';
import { chatDatabase } from '../chat-db-client.ts';

type StoredFileRow = { hash: string; storedPath?: string | null; name?: string } | null;

export function registerFilesHandlers(ipcMain: IpcMain): void {
  const getFile = (hash: string) => chatDatabase.request<StoredFileRow>('getFileRecord', hash);
  ipcMain.handle('files_list', () => chatDatabase.request('listFileRecords'));
  ipcMain.handle('files_pin', (_e, { hash, pinned }) => chatDatabase.request('setFilePinned', hash, !!pinned));

  /**
   * Moves a stored file to the OS trash and forgets its registry row. Only paths
   * inside the attachment store are trashed; a row pointing anywhere else (a
   * generated document, say) just leaves the registry, because that file belongs
   * to its project and is deleted from there.
   */
  ipcMain.handle('files_trash', async (_e, { hash }) => {
    const file = await getFile(hash);
    if (!file) return { ok: false, error: 'unknown file' };
    const stored = storedPathIn(String(file.storedPath || ''));
    if (stored) {
      try {
        await shell.trashItem(stored); // the OS trash, never a hard delete
      } catch (err: unknown) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
    await chatDatabase.request('deleteFileRecord', hash);
    return { ok: true };
  });
}
