import { contextBridge, ipcRenderer, webFrame, webUtils } from 'electron';
import type { AvenBridge, Flushed, News } from '../shared/api';
import type { TakeResult } from '../shared/files';

/** What saves the last words, once the page has said it, and whether Aven asked for that before: closed in the first
    instant, the question comes before anything listens, and would be lost. */
let save: (() => Promise<Flushed>) | null = null;
let asked = false;
const flush = () => {
  asked = !save;
  // A save that went wrong in an unforeseen way counts as lost, never as saved or kept.
  void save?.()
    .catch((): Flushed => 'lost')
    .then((how) => ipcRenderer.send('flushed', how));
};
ipcRenderer.on('flush', flush);

const bridge: AvenBridge = {
  call: (name, args) => ipcRenderer.invoke('library', name, args),
  ask: (name, args) => ipcRenderer.invoke('app', name, args),
  onNews: (hear) => {
    ipcRenderer.removeAllListeners('news');
    ipcRenderer.on('news', (_event, news: News) => hear(news));
  },
  onFlush: (how) => {
    save = how;
    if (asked) flush();
  },
  setTheme: (theme) => ipcRenderer.send('theme', theme),
  setScale: (scale) => webFrame.setZoomFactor(Math.min(1.5, Math.max(0.9, scale))),
  platform: process.platform,
  takeFiles: (files) => {
    // A screenshot on the clipboard is a File too, but stands nowhere on the disk.
    const paths = files.map((f) => webUtils.getPathForFile(f));
    const without = paths.flatMap((p, i) => (p ? [] : [i]));
    return ipcRenderer.invoke('take', paths.filter(Boolean)).then((taken: TakeResult) => ({ ...taken, without }));
  },
  bringFiles: (files) => ipcRenderer.invoke('bring-in', files.map((f) => webUtils.getPathForFile(f)).filter(Boolean)),
};
contextBridge.exposeInMainWorld('aven', bridge);
