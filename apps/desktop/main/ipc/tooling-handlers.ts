import type { IpcMain } from 'electron';
import { panelPickElement, panelPickCancel } from '../browser-picker.ts';
import {
  panelState, panelSetHost, panelSelectScope, withBrowserScope,
  panelOpenTab, panelSetActive, panelCloseTab, panelSetVisible, panelSetPresentation, panelSetViewport,
  panelNavigate as browserNavigate, panelSnapshot as browserSnapshot, panelClick as browserClick,
  panelScreenshot as browserScreenshot, panelCloseTab as browserClose
} from '../browser-panel.ts';
import { generatePptx, parseSlidesFromMarkdown } from '../slides.ts';
import { generateDocx, generateXlsx, generatePdf } from '../generated-documents.ts';

export function registerToolingHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('browser_get_state', (_e, { scope }) => withBrowserScope(scope, () => panelState(scope)));
  ipcMain.handle('browser_select_scope', (_e, { scope }) => panelSelectScope(scope));
  ipcMain.handle('browser_open_tab', (_e, { url, scope } = {}) => withBrowserScope(scope, () => panelOpenTab(url)));
  ipcMain.handle('browser_set_active', (_e, { tabId, scope }) => withBrowserScope(scope, () => panelSetActive(tabId)));
  ipcMain.handle('browser_close_tab', (_e, { tabId, scope } = {}) => withBrowserScope(scope, () => panelCloseTab(tabId)));
  ipcMain.handle('browser_panel_visible', (_e, { visible, scope }) => withBrowserScope(scope, () => panelSetVisible(visible)));
  ipcMain.handle('browser_panel_presentation', (event, presentation) => withBrowserScope(presentation.scope, () => { if (!panelSetHost(event.sender, presentation.exposed)) return { image: null }; return panelSetPresentation(presentation); }));
  ipcMain.handle('browser_viewport', (_e, { preset, tabId, scope } = {}) => withBrowserScope(scope, () => panelSetViewport(preset, tabId)));

  ipcMain.handle('browser_navigate', (_e, { url, tabId, scope, fast }) => withBrowserScope(scope, () => browserNavigate(url, tabId, fast ? { fast: true } : undefined)));
  ipcMain.handle('browser_snapshot', (_e, { tabId, scope } = {}) => withBrowserScope(scope, () => browserSnapshot(tabId)));
  ipcMain.handle('browser_click', (_e, { text, tabId, scope }) => withBrowserScope(scope, () => browserClick(text, tabId)));
  ipcMain.handle('browser_pick_element', (_e, { tabId, scope, multi } = {}) => withBrowserScope(scope, () => panelPickElement(tabId, !!multi)));
  ipcMain.handle('browser_pick_cancel', (_e, { tabId, scope } = {}) => withBrowserScope(scope, () => panelPickCancel(tabId)));
  ipcMain.handle('browser_screenshot', (_e, { tabId, scope } = {}) => withBrowserScope(scope, () => browserScreenshot(tabId)));
  ipcMain.handle('browser_close', (_e, { tabId, scope } = {}) => withBrowserScope(scope, () => browserClose(tabId)));

  ipcMain.handle('generate_pptx', (_e, { data }) => generatePptx(data));
  ipcMain.handle('parse_slides_from_markdown', (_e, { markdown }) => parseSlidesFromMarkdown(markdown));
  ipcMain.handle('generate_docx', (_e, { data }) => generateDocx(data));
  ipcMain.handle('generate_xlsx', (_e, { data }) => generateXlsx(data));
  ipcMain.handle('generate_pdf', (_e, { data }) => generatePdf(data));
}
