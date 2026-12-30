/* While the online door is open, or being opened, closing the window keeps Aven running: its sign stands by the clock,
   with "Open Aven", "Go offline" and "Quit". And "Start with Windows", which removing Aven takes away
   (build/installer.nsh). */

import { app, Menu, nativeImage, Tray, type BrowserWindow } from 'electron';
import path from 'node:path';

/** The name of the entry Windows starts at signing in: the installer's script removes it by this name. */
export const RUN_NAME = 'Aven 2';

export interface TrayParts {
  win: () => BrowserWindow | null;
  keeps: () => boolean;
  goOffline: () => void;
  failed: (error: unknown) => void;
}

export function makeTray(parts: TrayParts) {
  let tray: Tray | null = null;
  let told = false;

  const open = () => {
    const win = parts.win();
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  };
  const menu = () =>
    Menu.buildFromTemplate([
      { label: 'Open Aven', click: open },
      {
        label: 'Go offline',
        click: () => {
          parts.goOffline();
          // Closed and no longer online, Aven would be running with nothing to show for it.
          if (!parts.win()?.isVisible()) open();
        },
      },
      { label: 'Quit', click: () => app.quit() },
    ]);

  /** Puts the sign there, or takes it away, as the door stands. */
  const update = () => {
    if (parts.keeps() && !tray) {
      const icon = nativeImage.createFromPath(path.join(import.meta.dirname, 'icon.png')).resize({ width: 32 });
      try {
        if (icon.isEmpty()) throw new Error('The sign has no picture');
        tray = new Tray(icon);
        tray.setToolTip('Aven is online');
        tray.setContextMenu(menu());
        tray.on('click', open);
      } catch (e) {
        parts.failed(e); // then the window closes as ever, and Aven with it
      }
    } else if (!parts.keeps() && tray) {
      tray.destroy();
      tray = null;
      // Without its sign Aven must not run unseen: it would hold the library, and nobody could end it.
      if (parts.win()?.isVisible() === false) open();
    }
  };

  return {
    update,
    /** Whether Aven may run on with its window closed: it is online, and its sign stands. */
    stays(): boolean {
      update();
      return parts.keeps() && tray !== null;
    },
    open,
    /** The window was closed and only hidden: the first time it says where Aven went. */
    hidden() {
      update();
      if (!told && tray && process.platform === 'win32') {
        told = true;
        tray.displayBalloon({ title: 'Aven stays on', content: 'It is online. Its sign by the clock opens it, goes offline or quits.' }); // prettier-ignore
      }
    },
    /** For a test: the sign's words, and its press by name. */
    test: () => (tray ? { open, items: ['Open Aven', 'Go offline', 'Quit'], press: (label: string) => menu().items.find((i) => i.label === label)?.click() } : null), // prettier-ignore
    close() {
      tray?.destroy();
      tray = null;
    },
  };
}

/** Only the installed Aven on Windows is started by Windows; elsewhere nothing is written. */
export function startWithWindows(on: boolean): void {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: on, name: RUN_NAME, args: ['--hidden'] });
}
