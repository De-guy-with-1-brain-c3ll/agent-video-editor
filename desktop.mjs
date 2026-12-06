import { app, BrowserWindow, dialog, ipcMain, safeStorage } from 'electron';
import { fork } from 'node:child_process';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const testing = process.argv.includes('--smoke-test');
let server;
let window;

app.on('before-quit', () => server?.kill());
app.on('window-all-closed', () => app.quit());

async function openEditor() {
  server = fork(join(root, 'server.mjs'), [], {
    env: {
      ...process.env, PORT: '0', ELECTRON_RUN_AS_NODE: '1',
      EDITOR_RUNS_DIR: join(app.getPath('userData'), 'projects'),
    },
    windowsHide: true,
  });
  const origin = await new Promise((resolve, reject) => {
    server.once('message', ({ port }) => resolve(`http://127.0.0.1:${port}`));
    server.once('error', reject);
    server.once('exit', code => reject(new Error(`Editor backend exited (${code}).`)));
  });
  const preferences = join(app.getPath('userData'), 'model-settings.bin');
  if (!testing && safeStorage.isEncryptionAvailable()) {
    try {
      const settings = JSON.parse(safeStorage.decryptString(await readFile(preferences)));
      server.send({ type: 'saved-settings', settings });
    } catch {
      // An absent or unreadable preference file leaves the editor at its defaults.
    }
  }
  server.on('message', async message => {
    if (message?.type !== 'save-settings') return;
    let success = false;
    try {
      if (!testing && safeStorage.isEncryptionAvailable()) {
        const temporary = `${preferences}.${message.id}.tmp`;
        await writeFile(temporary, safeStorage.encryptString(JSON.stringify(message.settings)), { mode: 0o600 });
        await rename(temporary, preferences);
        success = true;
      }
    } catch { /* Settings remain available in memory for this session. */ }
    if (server.connected) server.send({ type: 'settings-result', id: message.id, success });
  });
  window = new BrowserWindow({
    title: 'Agent Video Editor', width: 1460, height: 920, minWidth: 850, minHeight: 620,
    backgroundColor: '#101114', show: false, autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      preload: join(root, 'preload.cjs'),
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== origin) event.preventDefault();
  });
  ipcMain.handle('select-footage', async event => {
    if (event.sender !== window.webContents || event.senderFrame.url !== origin + '/') return null;
    const result = await dialog.showOpenDialog(window, { properties: ['openDirectory'] });
    return result.canceled ? null : result.filePaths[0];
  });
  await window.loadURL(origin);
  if (testing) {
    if (!(await window.webContents.executeJavaScript(`(async () => {
      const questions = document.querySelector('#setup-questions');
      document.querySelector('#skip-setup').click();
      const skipped = questions.hidden && !document.querySelector('#back-to-questions').hidden;
      document.querySelector('#back-to-questions').click();
      const modelSettings = await (await fetch('/settings')).json();
      return skipped && !questions.hidden && modelSettings.provider === 'codex' &&
        !!document.querySelector('#chat-form') &&
        !!document.querySelector('#settings-dialog') &&
        !!document.querySelector('#work-progress') &&
        !!document.querySelector('#timeline') &&
        !!document.querySelector('#audio-track') &&
        !document.querySelector('#browse-folder').hidden &&
        typeof window.desktop.selectFootage === 'function';
    })()`))) {
      throw new Error('The desktop workspace failed to load.');
    }
    console.log('Desktop window loaded with progress and model settings.');
    app.quit();
  } else {
    window.show();
  }
}

app.whenReady().then(openEditor).catch(error => {
  server?.kill();
  if (testing) console.error(error);
  else dialog.showErrorBox('Agent Video Editor', error.message);
  app.exit(1);
});
