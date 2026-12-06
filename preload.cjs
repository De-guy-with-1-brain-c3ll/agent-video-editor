const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  selectFootage: () => ipcRenderer.invoke('select-footage'),
});
