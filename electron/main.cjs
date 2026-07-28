const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  shell,
  Tray,
} = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let alarmBeepTimers = [];

const isDev = !app.isPackaged;

function assetPath(filename) {
  return isDev
    ? path.join(__dirname, '..', 'public', 'assets', filename)
    : path.join(__dirname, '..', 'dist', 'assets', filename);
}

function showMainWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 980,
    minHeight: 680,
    show: false,
    backgroundColor: '#f7f4ff',
    autoHideMenuBar: true,
    icon: assetPath('app-icon.png'),
    title: `Missione Turno ${app.getVersion()}`,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
      if (process.platform === 'darwin') app.dock.hide();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

function createTray() {
  const icon = nativeImage.createFromPath(assetPath('app-icon.png')).resize({
    width: 24,
    height: 24,
  });

  tray = new Tray(icon);
  tray.setToolTip('Missione Turno');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: 'Apri Missione Turno',
        click: showMainWindow,
      },
      { type: 'separator' },
      {
        label: 'Esci completamente',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]),
  );
  tray.on('double-click', showMainWindow);
}

function showNativeNotification(title, body) {
  if (!Notification.isSupported()) return;
  const notification = new Notification({
    title: String(title).slice(0, 80),
    body: String(body).slice(0, 240),
    icon: assetPath('app-icon.png'),
    silent: false,
  });
  notification.on('click', showMainWindow);
  notification.show();
}

function playSystemAlarm() {
  alarmBeepTimers.forEach(clearTimeout);
  alarmBeepTimers = [0, 700, 1_400].map((delay) =>
    setTimeout(() => shell.beep(), delay),
  );
}

ipcMain.handle('desktop:notify', (_event, payload = {}) => {
  showNativeNotification(payload.title || 'Missione Turno', payload.body || '');
  return true;
});

ipcMain.handle('desktop:alarm', (_event, payload = {}) => {
  mainWindow?.setAlwaysOnTop(true, 'floating');
  showMainWindow();
  mainWindow?.flashFrame(true);
  playSystemAlarm();
  showNativeNotification(
    payload.title || 'Fine turno!',
    payload.body || 'Hai ancora alcune missioni da completare.',
  );
  setTimeout(() => mainWindow?.setAlwaysOnTop(false), 3_000);
  return true;
});

ipcMain.handle('desktop:stop-flash', () => {
  alarmBeepTimers.forEach(clearTimeout);
  alarmBeepTimers = [];
  mainWindow?.flashFrame(false);
  mainWindow?.setAlwaysOnTop(false);
  return true;
});

ipcMain.handle('desktop:get-launch-on-startup', () => {
  return app.getLoginItemSettings().openAtLogin;
});

ipcMain.handle('desktop:set-launch-on-startup', (_event, enabled) => {
  app.setLoginItemSettings({
    openAtLogin: Boolean(enabled),
    openAsHidden: false,
  });
  return app.getLoginItemSettings().openAtLogin;
});

ipcMain.handle('desktop:save-backup', async (_event, jsonText) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Salva backup di Missione Turno',
    defaultPath: `missione-turno-backup-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: 'Backup JSON', extensions: ['json'] }],
  });

  if (result.canceled || !result.filePath) return { canceled: true };
  await fs.writeFile(result.filePath, String(jsonText), 'utf8');
  return { canceled: false, filePath: result.filePath };
});

ipcMain.handle('desktop:load-backup', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Ripristina backup di Missione Turno',
    properties: ['openFile'],
    filters: [{ name: 'Backup JSON', extensions: ['json'] }],
  });

  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  const content = await fs.readFile(result.filePaths[0], 'utf8');
  return { canceled: false, content, filePath: result.filePaths[0] };
});

app.whenReady().then(() => {
  createWindow();
  createTray();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else showMainWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform === 'darwin') return;
  // L'app rimane attiva nell'area di notifica per controllare le scadenze.
});
