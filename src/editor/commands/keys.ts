/* The editor's keys, made from the list of writing commands (registry.ts). */

import { Extension } from '@tiptap/core';
import { COMMANDS } from './registry';

/** The editor's keys, made from the list above. Tab is left to the lists and tables themselves. */
export const Keys = Extension.create({
  name: 'keys',
  priority: 1000,
  addKeyboardShortcuts() {
    const own = Object.values(COMMANDS).filter((c) => c.keys?.startsWith('Ctrl+'));
    return Object.fromEntries(
      own.map((c) => [
        (c.keys as string).replace('Ctrl+', 'Mod-').replace('Shift+', 'Shift-'),
        () => {
          if (!c.can(this.editor)) return true;
          c.run(this.editor);
          return true;
        },
      ]),
    );
  },
});
