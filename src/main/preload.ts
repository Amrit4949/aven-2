import { contextBridge, ipcRenderer, webFrame } from 'electron';
import type { AvenBridge } from '../shared/api';

const bridge: AvenBridge = {
  call: (name, args) => ipcRenderer.invoke('library', name, args),
  onFlush: (save) => {
    ipcRenderer.removeAllListeners('flush');
    ipcRenderer.on('flush', () => {
      void save()
        .catch(() => undefined)
        .then(() => ipcRenderer.send('flushed'));
    });
  },
  setTheme: (theme) => ipcRenderer.send('theme', theme),
  setScale: (scale) => webFrame.setZoomFactor(Math.min(1.5, Math.max(0.9, scale))),
  platform: process.platform,
};
contextBridge.exposeInMainWorld('aven', bridge);
