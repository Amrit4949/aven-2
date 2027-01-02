/* What happened to Aven's window, for a check that failed and left no cause: every window event, each second start, and
   who called for the window or for a dialog (by the names of the functions only). It changes nothing that Aven does. */

export const listenToWindow = (app) =>
  app.evaluate(({ app: aven, BrowserWindow, dialog }) => {
    const began = Date.now();
    const said = [];
    globalThis.windowSaid = said;
    const note = (line) => said.push(`${Date.now() - began} ms: ${line}`);
    const by = () =>
      (new Error().stack ?? '')
        .split('\n')
        .slice(3, 7)
        .map((line) => /at (?:async )?([^ (]+) \(/.exec(line)?.[1] ?? '?')
        .join(' < ');
    const hear = (win) => {
      for (const event of ['ready-to-show', 'show', 'hide', 'focus', 'restore', 'close', 'closed'])
        win.on(event, () => note(`window ${win.id}: ${event}`));
      for (const name of ['show', 'showInactive', 'focus', 'restore', 'hide']) {
        const real = win[name].bind(win);
        win[name] = (...args) => {
          note(`window ${win.id}: ${name}() by ${by()}`);
          return real(...args);
        };
      }
    };
    const all = BrowserWindow.getAllWindows();
    note(`at first: ${all.map((w) => `window ${w.id} visible ${w.isVisible()}`).join(', ')}`);
    all.forEach(hear);
    aven.on('browser-window-created', (_event, win) => {
      note(`window ${win.id}: created`);
      hear(win);
    });
    aven.on('second-instance', (_event, argv) => note(`second start, hidden: ${argv.includes('--hidden')}`));
    const ask = dialog.showMessageBox.bind(dialog);
    dialog.showMessageBox = (...args) => {
      note(`dialog: ${args.at(-1).message} by ${by()}`);
      return ask(...args);
    };
  });

export const windowSaid = (app) =>
  app.evaluate(({ BrowserWindow }) =>
    [
      ...(globalThis.windowSaid ?? []),
      `now: ${BrowserWindow.getAllWindows()
        .map((w) => `window ${w.id} visible ${w.isVisible()}`)
        .join(', ')}; sign ${Boolean(globalThis.avenTray?.())}`,
    ].join('\n       '),
  );
