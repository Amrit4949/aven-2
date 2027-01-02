/* npm run test:app: what becomes of a link to a heading, whatever is done to the heading: it goes on finding that very
   heading, or its heading is gone and the link turns grey. It never leads to another one. Each case is a note of its
   own, changed by the keys; the heading the link names is looked for by its id in what was saved. All is made up. */
import { start } from './pasteKit.mjs';

const kit = await start();
const { page } = kit;
const t = (text) => ({ type: 'text', text });
const p = (text) => ({ type: 'paragraph', content: text ? [t(text)] : [] });
const h = (level, text, bid) => ({ type: 'heading', attrs: { level, ...(bid ? { bid } : {}) }, content: [t(text)] });
const heads = (id) => {
  const o = [];
  const v = (n) => {
    if (n.type === 'heading') o.push([n.attrs.bid, (n.content ?? []).map((c) => c.text ?? '').join('')]);
    n.content?.forEach(v);
  };
  kit.doc(id).forEach(v);
  return o;
};
const at = (text, where) =>
  page.evaluate(
    ([text, where]) => {
      const { editor } = document.querySelector('.note');
      let a = 0,
        s = 0;
      editor.state.doc.descendants((n, pos) => {
        if (!a && n.type.name === 'heading' && n.textContent === text) {
          a = pos;
          s = n.nodeSize;
        }
      });
      editor.view.focus();
      editor.commands.setTextSelection(
        where === 'start'
          ? a + 1
          : where === 'all'
            ? { from: a + 1, to: a + s - 1 }
            : where === 'mid'
              ? a + 4
              : a + s - 1,
      );
    },
    [text, where],
  );
const FOUND = (words) => words;
const GREY = null;
let n = 0;
const run = async (name, expected, steps, withIds = true) => {
  n += 1;
  const title = `Case ${n}`;
  const id = await kit.make(title, [
    p('Above it.'),
    h(2, 'Money bills', withIds ? 'aaaaaaaaaa' : undefined),
    p('Below it.'),
    h(2, 'Other', 'bbbbbbbbbb'),
    p('The end.'),
  ]);
  await kit.open(title);
  const was = withIds
    ? 'aaaaaaaaaa'
    : await page.evaluate(() => {
        const { editor } = document.querySelector('.note');
        let b;
        editor.state.doc.descendants((x) => {
          if (!b && x.type.name === 'heading') b = x.attrs.bid;
        });
        return b;
      });
  await steps(id);
  await kit.saved();
  const now = heads(id).find(([b]) => b === was);
  // A line with no words is no heading any more (`findHeading`).
  const got = now?.[1] || null;
  kit.check(`${name}: ${expected ? `it leads to “${expected}”` : 'it is grey'}`, got === expected, `${got}, of ${JSON.stringify(heads(id))}`); // prettier-ignore
};
const key = (k) => page.keyboard.press(k);
await run('Enter at its start', FOUND('Money bills'), async () => {
  await at('Money bills', 'start');
  await key('Enter');
});
await run(
  'Enter at its start, no ids kept',
  FOUND('Money bills'),
  async () => {
    await at('Money bills', 'start');
    await key('Enter');
  },
  false,
);
await run('Enter at its start, same words typed above as heading', FOUND('Money bills'), async () => {
  await at('Money bills', 'start');
  await key('Enter');
  await key('ArrowUp');
  await key('Control+Shift+2');
  await page.keyboard.type('Money bills');
});
await run('Enter in its middle', FOUND('Mon'), async () => {
  await at('Money bills', 'mid');
  await key('Enter');
});
await run('Enter at its end', FOUND('Money bills'), async () => {
  await at('Money bills', 'end');
  await key('Enter');
  await page.keyboard.type('x');
});
await run('words typed anew', FOUND('Finance bills'), async () => {
  await at('Money bills', 'all');
  await page.keyboard.type('Finance bills');
});
await run('made Large', FOUND('Money bills'), async () => {
  await at('Money bills', 'end');
  await key('Control+Shift+1');
});
await run('made text and heading again', GREY, async () => {
  await at('Money bills', 'end');
  await key('Control+Shift+0');
  await key('Control+Shift+2');
});
await run('made a list and back', GREY, async () => {
  await at('Money bills', 'end');
  await key('Control+Shift+8');
  await key('Control+Shift+8');
  await key('Control+Shift+2');
});
await run('joined to the line above and parted', GREY, async () => {
  await at('Money bills', 'start');
  await key('Backspace');
  await key('Enter');
});
await run('empty line above taken out by Backspace', FOUND('Money bills'), async () => {
  await at('Money bills', 'start');
  await key('Enter');
  await at('Money bills', 'start');
  await key('Backspace');
});
await run('quoted', FOUND('Money bills'), async () => {
  await at('Money bills', 'end');
  await page.evaluate(() => document.querySelector('.note').editor.commands.toggleAround('blockquote'));
});
await run('copied and pasted above', FOUND('Money bills'), async () => {
  await at('Money bills', 'all');
  await key('Control+c');
  await at('Above', 'start');
  await page.evaluate(() => {
    const { editor } = document.querySelector('.note');
    editor.commands.setTextSelection(1);
  });
  await key('Control+v');
});
await run('whole block copied, pasted above', FOUND('Money bills'), async () => {
  await page.evaluate(() => {
    const { editor } = document.querySelector('.note');
    editor.view.focus();
    const a = editor.state.doc.child(0).nodeSize;
    editor.commands.setTextSelection({ from: a + 1, to: a + editor.state.doc.child(1).nodeSize + 3 });
  });
  await key('Control+c');
  await page.evaluate(() => {
    const { editor } = document.querySelector('.note');
    editor.commands.setTextSelection(editor.state.doc.child(0).nodeSize - 1);
  });
  await key('Enter');
  await key('Control+v');
});
await run('whole note cut and pasted', FOUND('Money bills'), async () => {
  await key('Control+a');
  await page.evaluate(() => document.querySelector('.note').editor.view.focus());
  await key('Control+a');
  await key('Control+x');
  await key('Control+v');
});
await run('cut and pasted twice', FOUND('Money bills'), async () => {
  await page.evaluate(() => {
    const { editor } = document.querySelector('.note');
    editor.view.focus();
    const a = editor.state.doc.child(0).nodeSize;
    editor.commands.setTextSelection({ from: a + 1, to: a + editor.state.doc.child(1).nodeSize + 3 });
  });
  await key('Control+x');
  await key('Control+End');
  await key('Enter');
  await key('Control+v');
  await key('Enter');
  await key('Control+v');
});
/** Dragged by the events a drag makes: the words of the heading, with the line under it or without, to the last line. */
const drag = (withNext) => () =>
  page.evaluate((withNext) => {
    const { editor } = document.querySelector('.note');
    editor.view.focus();
    const { doc } = editor.state;
    const a = doc.child(0).nodeSize;
    const to = a + doc.child(1).nodeSize - 1 + (withNext ? doc.child(2).nodeSize : 0);
    editor.commands.setTextSelection({ from: a + 1, to });
    const h = document.querySelector('.note h2');
    const last = [...document.querySelectorAll('.note p')].at(-1);
    const [from, end] = [h.getBoundingClientRect(), last.getBoundingClientRect()];
    const dataTransfer = new DataTransfer();
    const send = (type, clientX, clientY, el) =>
      el.dispatchEvent(new DragEvent(type, { dataTransfer, clientX, clientY, bubbles: true, cancelable: true }));
    send('dragstart', from.left + 15, from.top + 10, h);
    for (const type of ['dragover', 'drop', 'dragend']) send(type, end.right - 30, end.top + 8, last);
  }, withNext);
await run('its words dragged into another line', GREY, drag(false));
await run('dragged away with the line under it', GREY, drag(true));
await run('undo of a rename', FOUND('Money bills'), async () => {
  await at('Money bills', 'all');
  await page.keyboard.type('Finance bills');
  await key('Control+z');
});
await kit.end();
