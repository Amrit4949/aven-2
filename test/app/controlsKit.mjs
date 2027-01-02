/* What the walk through every control (`controls.mjs`) looks for, on whatever stands on the screen. Each control:
   whether it has a name, a tip where it is only a sign, a reason where it is greyed, and stands where the pointer
   can reach it; whether the Tab key and the arrows reach it; whether words are cut off or too faint to read. */

export const CONTROLS =
  'button, [role="button"], [role^="menuitem"], [role="option"], [role="radio"], [role="tab"], [role="switch"], ' +
  '[role="checkbox"], input, select, textarea, a[href], [role="separator"][tabindex]';

/** What is wrong with the controls under `roots`, and how many there are. Runs in the page. */
export function audit([roots, selector]) {
  const found = [];
  const shown = (e) => {
    const style = getComputedStyle(e);
    if (style.visibility === 'hidden' || style.display === 'none') return false;
    for (let at = e; at; at = at.parentElement) if (getComputedStyle(at).opacity === '0') return false;
    return e.getClientRects().length > 0;
  };
  const all = [...document.querySelectorAll(roots)].flatMap((r) => [
    ...(r.matches(selector) ? [r] : []),
    ...r.querySelectorAll(selector),
  ]);
  // The pages of the print preview are paper, not controls; what is inert is not there for anybody.
  const list = [...new Set(all)].filter((e) => shown(e) && !e.closest('.print-sheets, [inert]'));
  const name = (e) =>
    (e.getAttribute('aria-label') || '').trim() ||
    (e.labels?.[0]?.textContent ?? '').trim() ||
    (e.textContent ?? '').trim() ||
    (e.getAttribute('placeholder') ?? '').trim() ||
    (e.getAttribute('data-tip') ?? '').trim() ||
    (e.title ?? '').trim();
  const say = (e, what) =>
    found.push(`${what}: <${e.tagName.toLowerCase()} class="${e.getAttribute('class') ?? ''}"> “${name(e).slice(0, 50)}”`); // prettier-ignore
  for (const e of list) {
    if (!name(e)) say(e, 'no name');
    const words = (e.textContent ?? '').trim();
    const tag = e.tagName.toLowerCase();
    // A switch and a tick stand beside their words; a button that is only a sign needs a tip.
    const sign = tag === 'button' && !words && !e.matches('.switch, .tick');
    if (sign && !e.getAttribute('data-tip') && !e.title) say(e, 'a sign with no tip');
    if (e.disabled && !e.getAttribute('data-tip') && !e.closest('[data-tip]') && !e.closest('.set-row, .settings-rows'))
      say(e, 'greyed with no reason');
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const box = e.getBoundingClientRect();
    if (box.right > innerWidth + 1 || box.left < -1 || box.bottom > innerHeight + 1 || box.top < -1) {
      say(e, `off the window (${Math.round(box.left)},${Math.round(box.top)} ${Math.round(box.width)}x${Math.round(box.height)})`); // prettier-ignore
      continue;
    }
    if (e.disabled || getComputedStyle(e).pointerEvents === 'none') continue;
    const at = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    if (at && at !== e && !e.contains(at) && !at.closest('label')?.contains(e) && !(e.labels?.[0] === at))
      say(e, `covered by <${at.tagName.toLowerCase()} class="${at.getAttribute('class') ?? ''}">`);
  }
  // Words cut off where nothing says that there are more of them.
  for (const root of document.querySelectorAll(roots))
    for (const e of [root, ...root.querySelectorAll('*')]) {
      if (!shown(e) || !e.childNodes.length || e.closest('.ProseMirror, input, textarea, .tip')) continue;
      if (![...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue;
      const style = getComputedStyle(e);
      if (e.scrollWidth <= e.clientWidth + 1 || style.overflowX === 'visible' || /auto|scroll/.test(style.overflowX))
        continue;
      if (style.textOverflow !== 'ellipsis' && !style.webkitLineClamp.match(/\d/))
        found.push(`words cut off: <${e.tagName.toLowerCase()} class="${e.getAttribute('class') ?? ''}"> “${e.textContent.trim().slice(0, 50)}”`); // prettier-ignore
    }
  return { count: list.length, found };
}

/** Words that stand too faint on their ground: under 4.5 to 1 (3 to 1 from 24 px, or 19 px and bold). Greyed things
    and hints are let be, as docs/design.md says. Runs in the page. */
export function faint(roots) {
  // A colour mixed with another is told as "color(srgb 0.2 0.4 0.9 / 0.12)", in parts of one.
  const rgb = (s) => {
    const n = (s.match(/[\d.]+/g) ?? []).map(Number);
    return s.startsWith('color(') ? n.map((v, i) => (i < 3 ? v * 255 : v)) : n;
  };
  const light = ([r, g, b]) => {
    const f = (v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const over = (top, under) => {
    const a = top[3] ?? 1;
    return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a));
  };
  const ground = (e) => {
    const layers = [];
    for (let at = e; at; at = at.parentElement) {
      // The preview of the print is white paper in every theme.
      if (at.classList.contains('paper')) {
        layers.push([255, 255, 255]);
        break;
      }
      const c = rgb(getComputedStyle(at).backgroundColor);
      if (c.length === 3 || (c[3] ?? 0) > 0) layers.push(c);
      if (c.length === 3 || c[3] === 1) break;
    }
    return layers.reverse().reduce((under, top) => over(top, under), [255, 255, 255]);
  };
  const hint = getComputedStyle(document.documentElement).getPropertyValue('--text-3').trim();
  const probe = document.createElement('i');
  probe.style.color = hint;
  document.body.append(probe);
  const hinted = getComputedStyle(probe).color;
  probe.remove();
  const out = [];
  for (const root of document.querySelectorAll(roots))
    for (const e of [root, ...root.querySelectorAll('*')]) {
      if (![...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue;
      // A to-do that is done is greyed on purpose.
      if (
        !e.getClientRects().length ||
        e.closest('[disabled], .tip, .theme-picture, mark, [data-hl], [data-checked="true"]')
      )
        continue;
      const style = getComputedStyle(e);
      if (style.visibility === 'hidden' || style.color === hinted) continue;
      let opacity = 1;
      for (let at = e; at; at = at.parentElement) opacity *= Number(getComputedStyle(at).opacity);
      if (opacity < 0.9) continue;
      const bg = ground(e);
      const [a, b] = [light(over(rgb(style.color), bg)), light(bg)].sort((x, y) => y - x);
      const ratio = (a + 0.05) / (b + 0.05);
      const big = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 19 && style.fontWeight >= 600);
      if (ratio < (big ? 3 : 4.5))
        out.push(`faint ${ratio.toFixed(2)}: <${e.tagName.toLowerCase()} class="${e.getAttribute('class') ?? ''}"> “${e.textContent.trim().slice(0, 40)}” ${style.color}`); // prettier-ignore
    }
  return out;
}

/** Puts a mark on each control under `roots`, and answers what each is called. */
export function number([roots, selector]) {
  const shown = (e) => {
    const style = getComputedStyle(e);
    for (let at = e; at; at = at.parentElement) if (getComputedStyle(at).opacity === '0') return false;
    return style.visibility !== 'hidden' && e.getClientRects().length > 0;
  };
  document.querySelectorAll('[data-walk]').forEach((e) => e.removeAttribute('data-walk'));
  const all = [...document.querySelectorAll(roots)].flatMap((r) => [
    ...(r.matches(selector) ? [r] : []),
    ...r.querySelectorAll(selector),
  ]);
  return [...new Set(all)]
    .filter((e) => shown(e) && !e.closest('.print-sheets, [inert]'))
    .map((e, i) => {
      e.setAttribute('data-walk', String(i));
      const radio = e.getAttribute('role') === 'radio' || e.getAttribute('role') === 'tab';
      return {
        i,
        name: (e.getAttribute('aria-label') || e.textContent || e.getAttribute('placeholder') || '')
          .trim()
          .slice(0, 60),
        tag: e.tagName.toLowerCase(),
        type: e.getAttribute('type') ?? '',
        // A title in the trash can be read and not written in.
        off: Boolean(e.disabled || e.readOnly) || e.getAttribute('aria-disabled') === 'true',
        // The line between two columns, which is dragged; and what stands in the words of a note.
        drag: e.getAttribute('role') === 'separator',
        inNote: e.closest('.ProseMirror') !== null,
        // Already what is chosen: a press changes nothing, and is right to.
        chosen:
          (radio && (e.getAttribute('aria-checked') === 'true' || e.getAttribute('aria-selected') === 'true')) ||
          e.getAttribute('aria-current') === 'page' ||
          e.matches('.pen-bar [aria-pressed="true"]') ||
          (e.getAttribute('role') === 'option' && e.getAttribute('aria-selected') === 'true'),
      };
    });
}

/** What a press can change: the page, what has the keys, the look, and what the system was asked for. That the pressed
    control itself has the keys now is told apart (`own`): a button that does nothing takes them too. `i` is its mark,
    and `name` what it is called where the editor has drawn it anew. Runs in the page. */
export function print({ i, name }) {
  const at = document.activeElement;
  const own = at !== null && (at.getAttribute('data-walk') === String(i) || (name !== '' && (at.getAttribute('aria-label') || at.textContent || '').trim().slice(0, 60) === name)); // prettier-ignore
  const body = document.body.cloneNode(true);
  body.querySelectorAll('.tip, [data-walk]').forEach((e) => {
    if (e.classList.contains('tip')) e.remove();
    else e.removeAttribute('data-walk');
  });
  const html = body.innerHTML.replace(/ style="[^"]*"/g, '');
  const sizes = [...document.querySelectorAll('.note-list, .sidebar')].map((e) => Math.round(e.offsetWidth));
  const scrolled = [...document.querySelectorAll('.set-scroll, .note-scroll, .dialog-body')].map((e) => e.scrollTop);
  const fields = [...document.querySelectorAll('input, textarea')].map((e) => `${e.value}${e.checked}`);
  const full = document.fullscreenElement?.className ?? '';
  const look = `${document.documentElement.dataset.theme} ${sizes} ${scrolled} ${fields} ${getSelection()} ${full}`;
  return { page: `${html}|${look}`, keys: `${at?.tagName}.${at?.getAttribute('aria-label') ?? at?.className}`, own };
}

/** Every control under `roots` that neither Tab nor the arrows reach. The page stands as `open` left it. */
export async function unreached(page, roots) {
  const all = await page.evaluate(number, [roots, CONTROLS]);
  const seen = new Set();
  const here = () => page.evaluate(() => document.activeElement?.getAttribute('data-walk'));
  const note = async () => {
    const i = await here();
    if (i != null) seen.add(Number(i));
    return i;
  };
  await note();
  for (let n = 0; n < 200 && seen.size < all.length; n += 1) {
    await page.keyboard.press('Tab');
    await note();
    // In a menu or a list the arrows go from one row to the next. Choices side by side are reached by Tab.
    const inside = await page.evaluate(() =>
      Boolean(document.activeElement?.closest('[role="menu"], [role="listbox"]')),
    );
    if (inside) {
      let last = null;
      for (let k = 0; k < 40; k += 1) {
        await page.keyboard.press('ArrowDown');
        const now = await note();
        if (now === last) break;
        last = now;
      }
    }
  }
  // Tab stops in the note, where it sets the line further in. What stands behind it is reached from the other end.
  // From a mark of the walk's own at the very end: without it the browser goes on from wherever the keys were last.
  await page.evaluate(() => {
    const end = document.body.appendChild(document.createElement('button'));
    end.id = 'end-of-walk';
    end.focus();
  });
  for (let n = 0; n < 12 && all.some((c) => !c.off && !c.inNote && !seen.has(c.i)); n += 1) {
    await page.keyboard.press('Shift+Tab');
    await note();
  }
  await page.evaluate(() => document.getElementById('end-of-walk')?.remove());
  // In the note itself Ctrl+Shift+Enter ticks a to-do (keys.mjs), and a picture or a recording is chosen with the arrows
  // and has its menu by the menu key (writing.mjs).
  return all.filter((c) => !c.off && !c.inNote && !seen.has(c.i)).map((c) => c.name || c.tag);
}
