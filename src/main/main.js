// SewaGuide Electron main process.
// It owns the vault and the session. The window (renderer) can only call the small set of
// functions listed in preload.js, and every request is checked here.

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const { Session } = require('../core/session.js');
const { buildChecklist } = require('../core/engine.js');
const service = require('../../content/sample-service.json');

let session;
let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 700,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  // Never open new windows or navigate away from our own page.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());
}

// Small helper: run an action and return { ok: true, ... } or { ok: false, error }.
function handle(channel, action) {
  ipcMain.handle(channel, (event, ...args) => {
    try {
      return { ok: true, value: action(...args) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
}

function isPlainText(value, maxLength) {
  return typeof value === 'string' && value.length <= maxLength;
}

app.whenReady().then(() => {
  session = new Session({ vaultPath: path.join(app.getPath('userData'), 'vault.json') });

  handle('auth:hasAccount', () => session.hasAccount());

  handle('auth:create', (password) => {
    if (!isPlainText(password, 200)) throw new Error('Invalid password');
    session.createAccount(password);
    return true;
  });

  handle('auth:unlock', (password) => {
    if (!isPlainText(password, 200)) throw new Error('Invalid password');
    session.unlock(password);
    return true;
  });

  handle('auth:lock', () => {
    session.lock();
    return true;
  });

  handle('auth:touch', () => {
    session.touch();
    return true;
  });

  handle('content:getService', () => {
    if (!session.isUnlocked()) throw new Error('Locked');
    return service;
  });

  handle('content:buildChecklist', (facts) => {
    if (!session.isUnlocked()) throw new Error('Locked');
    if (typeof facts !== 'object' || facts === null) throw new Error('Invalid answers');
    return buildChecklist(service, facts);
  });

  handle('vault:getProfile', () => session.getData().profile);

  handle('vault:saveProfile', (profile) => {
    if (typeof profile !== 'object' || profile === null) throw new Error('Invalid profile');
    if (!isPlainText(profile.fullName, 100)) throw new Error('Invalid name');
    const data = session.getData();
    data.profile = { fullName: profile.fullName };
    session.saveData(data);
    return true;
  });

  createWindow();

  // Check for inactivity every 10 seconds and tell the window if we locked.
  setInterval(() => {
    if (session.checkAutoLock() && mainWindow) {
      mainWindow.webContents.send('auto-locked');
    }
  }, 10 * 1000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
