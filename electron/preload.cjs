const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('missioneTurnoDesktop', {
  notify: (payload) => ipcRenderer.invoke('desktop:notify', payload),
  alarm: (payload) => ipcRenderer.invoke('desktop:alarm', payload),
  stopFlash: () => ipcRenderer.invoke('desktop:stop-flash'),
  getLaunchOnStartup: () => ipcRenderer.invoke('desktop:get-launch-on-startup'),
  setLaunchOnStartup: (enabled) =>
    ipcRenderer.invoke('desktop:set-launch-on-startup', enabled),
  saveBackup: (jsonText) => ipcRenderer.invoke('desktop:save-backup', jsonText),
  loadBackup: () => ipcRenderer.invoke('desktop:load-backup'),
});
