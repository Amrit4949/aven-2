/* A video in a note: its picture, play, a line to jump on, the time, the speed, sound and full screen; either edge
   makes it narrower or wider. It is part of the editor's own drawing of the note. Playing, jumping and full screen are
   only looking: nothing of them is written. A new width is one step of undo. */

import { Extension, type NodeViewRendererProps } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import type { Node as PMNode } from '@tiptap/pm/model';
import { NodeSelection } from '@tiptap/pm/state';
import { fileUrl } from '../../shared/files';
import { timeName } from '../../shared/text/timeName';
import { letter } from '../composing';
import { donePlaying, nowPlaying } from './oneAtATime';
import { whenLength } from './videoFacts';

export interface VideoSource {
  /** Whether its file lies in the library. */
  there: (id: string) => Promise<boolean>;
  icon: (name: 'play' | 'pause' | 'sound' | 'soundOff' | 'expand') => Node;
}

/** What a video asks of the app: its menu, or a copy to be opened. The event bubbles up from the video. */
export interface VideoAsk {
  do: 'menu' | 'open';
  id: string;
  name: string;
  pos: number;
  at: { x: number; y: number } | null;
  /** What the menu can do with the player itself; null where the file cannot be played. */
  player: Player | null;
}
export interface Player {
  playing: boolean;
  muted: boolean;
  speed: number;
  toggle: () => void;
  by: (seconds: number) => void;
  faster: () => void;
  mute: () => void;
  fullScreen: () => void;
}

export const SPEEDS = [1, 1.25, 1.5, 2];
/** The least and the most of the width of the page a video takes, in per cent. */
const NARROWEST = 20;

/** How often a file did not play: a file that is back is asked for under another address. */
const failed = new Map<string, number>();

export function videoView(source: VideoSource) {
  return ({ node: start, editor, getPos }: NodeViewRendererProps) => {
    let node = start;
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, name: string) => {
      const made = document.createElement(tag);
      made.className = name;
      return made;
    };
    const dom = el('span', 'video');
    dom.contentEditable = 'false';
    const button = (name: string, label: string) => {
      const b = el('button', name);
      b.type = 'button';
      b.setAttribute('aria-label', label);
      b.dataset.tip = label;
      // The keys stay in the note.
      b.addEventListener('mousedown', (e) => e.preventDefault());
      return b;
    };
    const range = (name: string, most: string, step: string) => {
      const r = el('input', name);
      r.type = 'range';
      r.min = '0';
      r.max = most;
      r.step = step;
      r.value = '0';
      return r;
    };
    const view = el('span', 'video-view');
    const video = document.createElement('video');
    video.preload = 'auto';
    video.playsInline = true;
    video.disablePictureInPicture = true;
    view.append(video);
    const bar = el('span', 'video-bar');
    const play = button('video-play', 'Play');
    const line = range('video-line', '1', 'any');
    const time = el('span', 'video-time');
    const speed = button('video-speed', 'Speed');
    const sound = button('video-sound', 'Sound off');
    const volume = range('video-volume', '1', '0.05');
    volume.setAttribute('aria-label', 'How loud');
    const full = button('video-full', 'Full screen');
    full.append(source.icon('expand'));
    bar.append(play, line, time, speed, sound, volume, full);
    const trouble = el('span', 'video-trouble');
    const says = el('span', 'video-says');
    const open = button('video-open', 'Open');
    open.textContent = 'Open';
    open.dataset.tip = 'Open a copy';
    trouble.append(says, open);
    const left = el('span', 'video-edge video-edge-left');
    const right = el('span', 'video-edge video-edge-right');
    dom.append(view, bar, trouble, left, right, letter());

    let shown = '';
    let length = 0;
    let rate = 0;
    let broken = false;
    let gone = false;

    const draw = () => {
      const at = Math.min(video.currentTime, length);
      line.max = String(length || 1);
      line.value = String(at);
      time.textContent = `${timeName(at)} / ${timeName(length)}`;
      speed.textContent = `${SPEEDS[rate]}×`;
      const on = !video.paused;
      if (play.dataset.on !== String(on)) {
        play.dataset.on = String(on);
        play.replaceChildren(source.icon(on ? 'pause' : 'play'));
        play.setAttribute('aria-label', on ? 'Pause' : 'Play');
        play.dataset.tip = on ? 'Pause' : 'Play';
      }
      const quiet = video.muted || video.volume === 0;
      if (sound.dataset.on !== String(!quiet)) {
        sound.dataset.on = String(!quiet);
        sound.replaceChildren(source.icon(quiet ? 'soundOff' : 'sound'));
        sound.setAttribute('aria-label', quiet ? 'Sound on' : 'Sound off');
        sound.dataset.tip = quiet ? 'Sound on' : 'Sound off';
      }
      volume.value = String(quiet ? 0 : video.volume);
    };
    const toggle = () => {
      if (broken) return;
      if (!video.paused) return video.pause();
      if (video.ended) video.currentTime = 0;
      video.playbackRate = SPEEDS[rate]!;
      void video.play().catch(() => undefined);
    };
    const jump = (to: number) => {
      if (!broken && length) video.currentTime = Math.max(0, Math.min(length, to));
      draw();
    };
    const faster = () => {
      rate = (rate + 1) % SPEEDS.length;
      video.playbackRate = SPEEDS[rate]!;
      draw();
    };
    const mute = () => {
      video.muted = !video.muted;
      if (!video.muted && video.volume === 0) video.volume = 1;
      draw();
    };
    const fullScreen = () => {
      if (document.fullscreenElement === dom) void document.exitFullscreen();
      else void dom.requestFullscreen().catch(() => undefined);
    };

    // Esc leaves full screen wherever the keys are: they may well be in the note still.
    const leave = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      void document.exitFullscreen();
    };
    dom.addEventListener('fullscreenchange', () => {
      if (document.fullscreenElement === dom) window.addEventListener('keydown', leave, true);
      else window.removeEventListener('keydown', leave, true);
    });

    video.addEventListener('play', () => {
      nowPlaying(video);
      draw();
    });
    for (const e of ['timeupdate', 'pause', 'ended', 'seeked', 'volumechange']) video.addEventListener(e, draw);
    video.addEventListener('click', () => toggle());
    video.addEventListener('dblclick', (e) => {
      e.preventDefault();
      fullScreen();
    });
    const cannot = () => {
      broken = true;
      dom.classList.add('is-broken');
      const id = shown;
      void source.there(id).then((there) => {
        if (gone || shown !== id) return;
        says.textContent = there ? 'Cannot be played here' : 'Not on this computer';
        open.hidden = !there;
      });
    };
    video.addEventListener('error', () => {
      if (!video.getAttribute('src')) return;
      failed.set(shown, (failed.get(shown) ?? 0) + 1);
      cannot();
    });
    video.addEventListener('loadedmetadata', () => {
      if (!video.videoWidth) return cannot();
      // Its own size, where no width was chosen: never wider than the page.
      dom.style.setProperty('--own', `${video.videoWidth}px`);
    });

    play.addEventListener('click', toggle);
    speed.addEventListener('click', faster);
    sound.addEventListener('click', mute);
    full.addEventListener('click', fullScreen);
    line.addEventListener('input', () => jump(Number(line.value)));
    volume.addEventListener('input', () => {
      video.volume = Number(volume.value);
      video.muted = video.volume === 0;
    });

    const ask = (what: VideoAsk['do'], at: VideoAsk['at']) => {
      const pos = getPos();
      if (pos === undefined) return;
      const player: Player = {
        playing: !video.paused,
        muted: video.muted,
        speed: SPEEDS[rate]!,
        toggle,
        by: (seconds) => jump(video.currentTime + seconds),
        faster,
        mute,
        fullScreen,
      };
      const detail: VideoAsk = {
        do: what,
        id: String(node.attrs.id ?? ''),
        name: String(node.attrs.name ?? '') || 'Video',
        pos,
        at,
        player: broken ? null : player,
      };
      dom.dispatchEvent(new CustomEvent<VideoAsk>('video-ask', { bubbles: true, detail }));
    };
    open.addEventListener('click', () => ask('open', null));
    dom.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const pos = getPos();
      if (pos !== undefined && editor.isEditable)
        editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)));
      ask('menu', { x: e.clientX, y: e.clientY });
    });

    /** The keys that are in the player: Escape gives them back to the note, with the video chosen. */
    dom.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      const pos = getPos();
      if (pos !== undefined)
        editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)));
      editor.view.focus();
    });
    dom.addEventListener('video-focus', () => (broken ? open : play).focus());

    const widthOf = (width = node.attrs.width as number | null) => {
      dom.style.width = width ? `${width}%` : '';
      dom.classList.toggle('is-sized', Boolean(width));
    };
    /** Either edge, dragged away from the middle, makes it wider. */
    const edge = (handle: HTMLElement, outward: 1 | -1) => {
      handle.addEventListener('pointerdown', (e) => {
        if (!editor.isEditable || e.button) return;
        e.preventDefault();
        e.stopPropagation();
        const column = dom.parentElement!.clientWidth || 1;
        const from = dom.getBoundingClientRect().width;
        const x = e.clientX;
        let width: number | null = null;
        handle.setPointerCapture(e.pointerId);
        const move = (m: PointerEvent) => {
          width = Math.max(NARROWEST, Math.min(100, ((from + outward * (m.clientX - x)) / column) * 100));
          widthOf(width);
        };
        const end = (keep: boolean) => {
          handle.removeEventListener('pointermove', move);
          handle.removeEventListener('pointerup', up);
          window.removeEventListener('keydown', key, true);
          const pos = getPos();
          if (!keep || width === null || pos === undefined) return widthOf();
          const attrs = { ...node.attrs, width: Math.round(width * 10) / 10 };
          editor.view.dispatch(closeHistory(editor.state.tr).setNodeMarkup(pos, null, attrs, node.marks));
          editor.view.dispatch(closeHistory(editor.state.tr));
        };
        const up = () => end(true);
        const key = (k: KeyboardEvent) => {
          if (k.key !== 'Escape') return;
          k.preventDefault();
          k.stopPropagation();
          end(false);
        };
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', up);
        window.addEventListener('keydown', key, true);
      });
    };
    edge(left, -1);
    edge(right, 1);

    const stop = () => {
      video.pause();
      donePlaying(video);
      video.removeAttribute('src');
      video.load();
    };
    const show = () => {
      const name = String(node.attrs.name ?? '') || 'Video';
      dom.setAttribute('aria-label', `Video: ${name}`);
      video.setAttribute('aria-label', name);
      video.title = name;
      line.setAttribute('aria-label', `Place in ${name}`);
      widthOf();
      const id = String(node.attrs.id ?? '');
      if (id !== shown) {
        stop();
        shown = id;
        length = 0;
        broken = false;
        dom.classList.remove('is-broken');
        says.textContent = '';
        const again = failed.get(id);
        video.src = fileUrl(id) + (again ? `?${again}` : '');
        whenLength(video, (seconds) => {
          if (gone || shown !== id) return;
          length = seconds;
          draw();
        });
      }
      draw();
    };
    show();
    return {
      dom,
      update: (next: PMNode) => {
        if (next.type !== node.type) return false;
        node = next;
        show();
        return true;
      },
      selectNode: () => dom.classList.add('ProseMirror-selectednode'),
      deselectNode: () => dom.classList.remove('ProseMirror-selectednode'),
      // The player's own controls hear their presses and keys; a press on the picture also chooses the video.
      stopEvent: (e: Event) => e.type !== 'dragstart' && e.target !== dom && e.target !== video,
      ignoreMutation: () => true,
      destroy: () => {
        gone = true;
        window.removeEventListener('keydown', leave, true);
        if (document.fullscreenElement === dom) void document.exitFullscreen();
        stop();
      },
    };
  };
}

/** With a video chosen, Enter or Tab takes the keys into its player; Enter would else write over it. */
export const VideoKeys = Extension.create({
  name: 'videoKeys',
  priority: 1100,
  addKeyboardShortcuts() {
    const into = () => {
      const { selection } = this.editor.state;
      if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'video') return false;
      this.editor.view.nodeDOM(selection.from)?.dispatchEvent(new Event('video-focus'));
      return true;
    };
    return { Enter: into, Tab: into };
  },
});
