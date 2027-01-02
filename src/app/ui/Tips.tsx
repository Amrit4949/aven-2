/* The one tooltip of the window. Whatever has data-tip shows its name (and its keys, from
   data-keys) when the pointer rests on it or the Tab key reaches it. It lies above
   everything and is moved inwards at the edges, so it is never cut off. */

import { computePosition, flip, offset, shift } from '@floating-ui/dom';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { webLinkAt } from '../../editor/plugins/webLinks';
import { webTip } from '../../shared/text/webTip';
import { Kbd } from './controls';

const WAIT = 450;

export function Tips() {
  const [over, setOver] = useState<HTMLElement | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let now: HTMLElement | null = null;
    const show = (el: HTMLElement | null) => {
      if (el === now) return;
      now = el;
      clearTimeout(timer);
      setOver(null);
      if (el) timer = setTimeout(() => el.isConnected && setOver(el), WAIT);
    };
    // `data-cut` is a name that has a tip only while it is cut off with "…".
    const cut = (el: HTMLElement) => {
      const words = el.querySelector<HTMLElement>('.cut') ?? el;
      return words.scrollWidth > words.clientWidth;
    };
    const find = (e: Event) => {
      if (!(e.target instanceof Element)) return null;
      // A web address in a note says where it goes. Nothing is written into the note for it.
      const note = e.target.closest('.note');
      const link = note && webLinkAt(note, e.target);
      if (link) return link;
      const el = e.target.closest<HTMLElement>('[data-tip], [data-cut]');
      return el && (el.dataset.tip !== undefined || cut(el)) ? el : null;
    };
    const pointer = (e: Event) => show(find(e));
    const focus = (e: Event) => show((e.target as Element).matches(':focus-visible') ? find(e) : null);
    const away = () => show(null);
    window.addEventListener('pointerover', pointer);
    window.addEventListener('focusin', focus);
    for (const name of ['pointerdown', 'keydown', 'wheel', 'blur']) window.addEventListener(name, away, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerover', pointer);
      window.removeEventListener('focusin', focus);
      for (const name of ['pointerdown', 'keydown', 'wheel', 'blur']) window.removeEventListener(name, away, true);
    };
  }, []);
  useLayoutEffect(() => {
    const el = box.current;
    if (!over || !el) return;
    void computePosition(over, el, {
      placement: 'bottom',
      strategy: 'fixed',
      middleware: [offset(6), flip({ padding: 6 }), shift({ padding: 6 })],
    }).then(({ x, y }) => Object.assign(el.style, { left: `${x}px`, top: `${y}px`, opacity: '1' }));
  }, [over]);
  if (!over) return null;
  const words =
    over instanceof HTMLAnchorElement && over.closest('.note')
      ? webTip(over.getAttribute('href') ?? '')
      : (over.dataset.tip ?? over.dataset.cut);
  return (
    <div className="tip" ref={box} aria-hidden="true" key={words}>
      {words}
      {over.dataset.keys && <Kbd keys={over.dataset.keys} />}
    </div>
  );
}
