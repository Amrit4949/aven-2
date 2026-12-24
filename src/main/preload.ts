import { contextBridge, ipcRenderer, webFrame } from 'electron';
import type { AvenBridge, Flushed, News } from '../shared/api';

const bridge: AvenBridge = {
  call: (name, args) => ipcRenderer.invoke('library', name, args),
  ask: (name, args) => ipcRenderer.invoke('app', name, args),
  onNews: (hear) => {
    ipcRenderer.removeAllListeners('news');
    ipcRenderer.on('news', (_event, news: News) => hear(news));
  },
  onFlush: (save) => {
    ipcRenderer.removeAllListeners('flush');
    ipcRenderer.on('flush', () => {
      // A save that went wrong in an unforeseen way counts as lost, never as saved or kept.
      void save()
        .catch((): Flushed => 'lost')
        .then((how) => ipcRenderer.send('flushed', how));
    });
  },
  setTheme: (theme) => ipcRenderer.send('theme', theme),
  setScale: (scale) => webFrame.setZoomFactor(Math.min(1.5, Math.max(0.9, scale))),
  platform: process.platform,
};
contextBridge.exposeInMainWorld('aven', bridge);
