/* What the two tests of the pen and the drawing box share: pointers of all three kinds, and what is there. A
   finger draws until a pen was seen; after that it scrolls, and a palm does nothing. The events are made by the
   test: a real pen, a palm and a finger on a screen are not proven by it. */
import { tsImport } from 'tsx/esm/api';
import { start, until } from './pasteKit.mjs';

export { until };
export const { packPoints, unpackPoints } = await tsImport('../../src/shared/ink/points.ts', import.meta.url);
export const t = (text) => ({ type: 'text', text });
export const p = (text) => (text ? { type: 'paragraph', content: [t(text)] } : { type: 'paragraph' });
export const h = (text) => ({ type: 'heading', attrs: { level: 2 }, content: [t(text)] });
/** Points between two places. */
export const line = (from, to, n = 12) =>
  Array.from({ length: n + 1 }, (_, i) => [from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n]); // prettier-ignore

export async function startPen() {
  const kit = await start();
  const { page, app, check, wait } = kit;
  const cdp = await page.context().newCDPSession(page);
  // ---- pointers -----------------------------------------------------------------------------------------
  const pen = (type, [x, y], more = {}) =>
    cdp.send('Input.dispatchMouseEvent', { type, x, y, pointerType: 'pen', button: 'left', buttons: 1, force: 0.5, ...more }); // prettier-ignore
  const finger = (type, at) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1], id: 1, force: 0.5 }] : [] });
  async function stroke(points, { kind = 'mouse', shift = false } = {}) {
    const [first, ...rest] = points;
    const last = points.at(-1);
    if (kind === 'mouse') {
      await page.mouse.move(...first);
      if (shift) await page.keyboard.down('Shift');
      await page.mouse.down();
      for (const at of rest) await page.mouse.move(...at);
      await page.mouse.up();
      if (shift) await page.keyboard.up('Shift');
    } else if (kind === 'pen') {
      const modifiers = shift ? 8 : 0;
      await pen('mousePressed', first, { modifiers, clickCount: 1 });
      for (const at of rest) await pen('mouseMoved', at, { modifiers });
      await pen('mouseReleased', last, { modifiers, buttons: 0, clickCount: 1 });
    } else {
      await finger('touchStart', first);
      for (const at of rest) await finger('touchMove', at);
      await finger('touchEnd');
    }
    await wait(80);
  }
  /** The other end of a pen, which no tool of the test can turn: the events are made in the page. */
  const turned = (points) =>
    page.evaluate((points) => {
      const sheet = document.querySelector('.pen-layer');
      const send = (type, [x, y], buttons) =>
        sheet.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'pen', clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 5, buttons, bubbles: true })); // prettier-ignore
      send('pointerdown', points[0], 32);
      for (const at of points.slice(1)) send('pointermove', at, 32);
      send('pointerup', points.at(-1), 0);
    }, points);

  // ---- what is there ------------------------------------------------------------------------------------
  const json = () => page.evaluate(() => JSON.stringify(document.querySelector('.note').editor.getJSON()));
  const doc = async () => JSON.parse(await json()).content;
  const boxes = async () => (await doc()).filter((n) => n.type === 'drawing');
  const word = (text) =>
    page.evaluate((text) => {
      const walk = document.createTreeWalker(document.querySelector('.note'), NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const i = n.data.indexOf(text);
        if (i < 0) continue;
        const range = document.createRange();
        range.setStart(n, i);
        range.setEnd(n, i + text.length);
        const r = range.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, mid: (r.top + r.bottom) / 2 };
      }
      return null;
    }, text);
  const rect = (css, n = 0) =>
    page.evaluate(([css, n]) => {
      const r = document.querySelectorAll(css)[n]?.getBoundingClientRect();
      return r && { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    }, [css, n]); // prettier-ignore
  const marks = async (type) => {
    const out = [];
    const see = (n) => {
      for (const m of n.marks ?? []) if (m.type === type) out.push({ ...m.attrs, text: n.text });
      n.content?.forEach(see);
    };
    (await doc()).forEach(see);
    return out;
  };
  const on = async () => {
    if (!(await page.locator('.pen-bar').count())) await page.locator('.toolbar button', { hasText: 'Draw' }).click();
    await wait(100);
  };
  const off = async () => {
    if (await page.locator('.pen-bar').count()) await page.keyboard.press('Escape');
    await wait(100);
  };
  const tool = (name) => page.locator('.pen-bar').getByRole('button', { name, exact: true }).click();
  const undo = async () => {
    await page.keyboard.press('Control+z');
    await wait(80);
  };
  /** Does `act`, checks `ok` of it, and that one undo brings back exactly what was there. */
  async function one(name, act, ok) {
    const before = await json();
    await act();
    await wait(80);
    const changed = (await json()) !== before;
    const good = changed && (await ok());
    const after = await json();
    await undo();
    const back = (await json()) === before;
    check(`${name}, and one undo`, good && back, !changed ? 'nothing changed' : !good ? after.slice(0, 700) : `after undo: ${(await json()).slice(0, 700)}`); // prettier-ignore
  }
  return {
    kit,
    page,
    app,
    check,
    wait,
    pen,
    finger,
    stroke,
    turned,
    json,
    doc,
    boxes,
    word,
    rect,
    marks,
    on,
    off,
    tool,
    undo,
    one,
  };
}
