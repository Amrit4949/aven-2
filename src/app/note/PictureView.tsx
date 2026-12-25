/* A picture looked at large, over the whole window: the wheel zooms at the pointer (the only place in Aven where
   anything zooms), dragging moves it, the arrow keys go to the other pictures of the note, Escape goes back.
   Nothing is written. */

import type { Editor } from '@tiptap/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { penKey } from '../../editor/pen/penLayer';
import { pathsOf, type Stroke } from '../../shared/ink/draw';
import { fileUrl } from '../../shared/files';
import { IconButton } from '../ui/controls';
import { useLayer } from '../ui/layers';
import { useDialog } from '../ui/useDialog';

export interface Shown {
  id: string;
  caption: string;
  ink: (Stroke & { color: string })[];
}

/** The pictures of a note that are on this computer, in their order, and which of them stands at `pos`. */
export function picturesOf(editor: Editor, pos: number): { list: Shown[]; at: number } {
  const list: Shown[] = [];
  let at = 0;
  editor.state.doc.descendants((node, where) => {
    if (node.type.name !== 'picture' || !node.attrs.id) return;
    if (where === pos) at = list.length;
    list.push({
      id: String(node.attrs.id),
      caption: String(node.attrs.caption ?? ''),
      ink: penKey.getState(editor.state)?.hide ? [] : ((node.attrs.ink as Shown['ink'] | null) ?? []),
    });
  });
  return { list, at };
}

interface View {
  k: number;
  x: number;
  y: number;
}
const MOST = 8;

export function PictureView({
  list,
  start,
  onClose,
  onWords,
}: {
  list: Shown[];
  start: number;
  onClose: () => void;
  onWords: (id: string) => void;
}) {
  const [at, setAt] = useState(start);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<View>({ k: 1, x: 0, y: 0 });
  const [gone, setGone] = useState<string | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  // It takes the keys, keeps Tab inside and gives the focus back, as a dialog does.
  const box = useDialog<HTMLDivElement>();
  const picture = list[at];
  useLayer(onClose);

  /** As large as the window holds, never larger than the picture itself. */
  const fit = useCallback((w: number, h: number) => {
    const el = stage.current as HTMLDivElement;
    const k = Math.min(1, el.clientWidth / w, el.clientHeight / h);
    setView({ k, x: (el.clientWidth - w * k) / 2, y: (el.clientHeight - h * k) / 2 });
  }, []);
  useEffect(() => {
    if (!size) return undefined;
    const again = () => fit(size.w, size.h);
    window.addEventListener('resize', again);
    return () => window.removeEventListener('resize', again);
  }, [size, fit]);
  const go = useCallback(
    (by: 1 | -1) => {
      if (list.length < 2) return;
      setSize(null);
      setAt((i) => (i + by + list.length) % list.length);
    },
    [list.length],
  );
  useEffect(() => {
    // React's own wheel listener cannot stop the page from scrolling.
    const el = stage.current as HTMLDivElement;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      setView((v) => {
        const k = Math.min(MOST, Math.max(0.05, v.k * Math.exp(-e.deltaY / 400)));
        return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
      });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  if (!picture) return null;
  const drag = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    let { clientX, clientY } = e;
    const move = (m: PointerEvent) => {
      const dx = m.clientX - clientX;
      const dy = m.clientY - clientY;
      [clientX, clientY] = [m.clientX, m.clientY];
      setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
    };
    const end = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  };
  const height = size ? Math.max(1, Math.round((1000 * size.h) / size.w)) : 1000;
  return (
    <div
      ref={box}
      className="big-picture layer"
      role="dialog"
      aria-modal="true"
      aria-label="Picture"
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(1);
        else if (e.key === 'ArrowLeft') go(-1);
        else return;
        e.preventDefault();
      }}
    >
      <div className="big-bar">
        <IconButton
          icon="back"
          label="Picture before"
          keys="←"
          disabled={list.length < 2}
          {...(list.length < 2 ? { 'data-tip': 'This note has one picture' } : {})}
          onClick={() => go(-1)}
        />
        <span className="tnum">
          {at + 1} of {list.length}
        </span>
        <IconButton
          icon="forward"
          label="Next picture"
          keys="→"
          disabled={list.length < 2}
          {...(list.length < 2 ? { 'data-tip': 'This note has one picture' } : {})}
          onClick={() => go(1)}
        />
        <span className="grow" />
        <IconButton icon="readText" label="Copy text" onClick={() => onWords(picture.id)} />
        <span className="tnum big-zoom">{Math.round(view.k * 100)} %</span>
        <IconButton icon="close" label="Close" keys="Esc" onClick={onClose} />
      </div>
      <div className="big-stage" ref={stage} onPointerDown={drag} tabIndex={-1} data-first>
        {gone === picture.id && <p className="big-gone">This picture is not on this computer</p>}
        <div
          className="big-frame"
          style={{
            width: size?.w,
            height: size?.h,
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
            visibility: size ? 'visible' : 'hidden',
          }}
        >
          <img
            key={picture.id}
            src={fileUrl(picture.id)}
            alt={picture.caption || 'Picture'}
            draggable={false}
            onError={() => setGone(picture.id)}
            onLoad={(e) => {
              const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
              setSize({ w: w || 1, h: h || 1 });
              fit(w || 1, h || 1);
            }}
          />
          <svg className="pic-ink" viewBox={`0 0 1000 ${height}`} fill="none">
            {picture.ink.flatMap((stroke, i) =>
              pathsOf([stroke], 22, 10).paths.map((path, j) => (
                <path
                  key={`${i}-${j}`}
                  d={path.d}
                  strokeWidth={path.width}
                  style={{
                    stroke: `var(--${stroke.tool === 'pen' ? 'pen' : 'hl'}-${/^[a-z]+$/.test(stroke.color) ? stroke.color : 'red'})`,
                    opacity: stroke.tool === 'pen' ? 1 : 0.55,
                  }}
                />
              )),
            )}
          </svg>
        </div>
      </div>
      {picture.caption && <p className="big-caption">{picture.caption}</p>}
    </div>
  );
}
