/* A recording in a note: its name, play, a line to jump on, the time, the speed, and ⋯ for the rest. Playing is only looking:
   nothing here ever changes the note. One recording plays at a time. */

import type { NodeViewRendererProps } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { fileUrl } from '../../shared/files';
import { timeName } from '../../shared/text/timeName';
import { letter } from '../composing';
import { donePlaying, nowPlaying } from './oneAtATime';

export interface RecordingSource {
  /** Null: the file is not in the library. */
  facts: (id: string) => Promise<{ seconds: number | null } | null>;
  /** Whether its file lies in the library. */
  there: (id: string) => Promise<boolean>;
  icon: (name: 'play' | 'pause' | 'more') => Node;
}
/** The menu of one recording is asked for. */
export interface RecordingAsk {
  id: string;
  name: string;
  pos: number;
  at: Element;
  /** Asked for with the keys: the menu then plays and pauses too. */
  play?: () => void;
}

const SPEEDS = [1, 1.25, 1.5, 2];
/** How often a file did not play. The player keeps what an address once gave, also "not found": a file that is back
    is asked for under another address. */
const failed = new Map<string, number>();

export function recordingView(source: RecordingSource) {
  return ({ node: start, getPos }: NodeViewRendererProps) => {
    let node = start;
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, name: string) => {
      const made = document.createElement(tag);
      made.className = name;
      return made;
    };
    const dom = el('span', 'rec');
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
    const play = button('rec-play', 'Play');
    const title = el('span', 'rec-name');
    const line = el('input', 'rec-line');
    line.type = 'range';
    line.min = '0';
    line.step = 'any';
    line.value = '0';
    const time = el('span', 'rec-time');
    const speed = button('rec-speed', 'Speed');
    const more = button('rec-more', 'More for this recording');
    more.append(source.icon('more'));
    const trouble = el('span', 'rec-trouble');
    dom.append(letter(), play, title, line, time, speed, more, trouble);

    let audio: HTMLAudioElement | null = null;
    let known: Promise<number> | null = null;
    let length = 0;
    let rate = 0;
    let shown = '';
    let gone = false;

    const draw = () => {
      const at = audio?.currentTime ?? 0;
      line.max = String(length || 1);
      // While the length is being found the player stands at its end.
      line.value = String(Math.min(at, length));
      time.textContent = `${timeName(Math.min(at, length))} / ${timeName(length)}`;
      speed.textContent = `${SPEEDS[rate]}×`;
      const on = audio !== null && !audio.paused;
      if (play.dataset.on !== String(on)) {
        play.dataset.on = String(on);
        play.replaceChildren(source.icon(on ? 'pause' : 'play'));
        play.setAttribute('aria-label', on ? 'Pause' : 'Play');
        play.dataset.tip = on ? 'Pause' : 'Play';
      }
    };
    const cannot = (why: string) => {
      trouble.textContent = why;
      play.disabled = line.disabled = speed.disabled = true;
      play.dataset.tip = why;
    };

    /** Loads the sound when it is first needed. A recording made this way does not say how long it is until the
        player has once been sent to its end. */
    const ready = (): Promise<number> => {
      if (known) return known;
      const sound = new Audio();
      sound.preload = 'auto';
      audio = sound;
      known = new Promise<number>((done, fail) => {
        const found = () => {
          if (!Number.isFinite(sound.duration)) return;
          sound.removeEventListener('durationchange', found);
          length = sound.duration;
          sound.currentTime = 0;
          done(length);
        };
        sound.addEventListener('durationchange', found);
        sound.addEventListener('loadedmetadata', () => {
          if (Number.isFinite(sound.duration)) found();
          else sound.currentTime = 1e10;
        });
        sound.addEventListener('error', () => {
          const id = shown;
          failed.set(id, (failed.get(id) ?? 0) + 1);
          void source.there(id).then((there) => {
            if (!gone && shown === id)
              cannot(there ? 'Cannot be played here. “Save as” gives the file.' : 'Not on this computer');
          });
          fail(new Error('cannot play'));
        });
      });
      for (const e of ['timeupdate', 'play', 'pause', 'ended', 'seeked']) sound.addEventListener(e, draw);
      sound.addEventListener('play', () => nowPlaying(sound));
      const again = failed.get(shown);
      sound.src = fileUrl(shown) + (again ? `?${again}` : '');
      return known;
    };

    play.addEventListener('click', () => {
      if (audio && !audio.paused) return audio.pause();
      void ready()
        .then(async () => {
          if (gone || !audio) return;
          nowPlaying(audio);
          audio.playbackRate = SPEEDS[rate]!;
          await audio.play();
        })
        .catch(() => undefined);
    });
    let wanted = 0;
    line.addEventListener('input', () => {
      wanted = Number(line.value);
      const share = wanted / Number(line.max);
      void ready()
        .then((all) => {
          if (audio) audio.currentTime = Math.min(all, share * all);
          draw();
        })
        .catch(() => undefined);
    });
    speed.addEventListener('click', () => {
      rate = (rate + 1) % SPEEDS.length;
      if (audio) audio.playbackRate = SPEEDS[rate]!;
      draw();
    });
    let byKey = false;
    more.addEventListener('pressed-by-key', () => (byKey = true));
    more.addEventListener('click', () => {
      const pos = getPos();
      if (pos === undefined) return;
      const keys = byKey;
      byKey = false;
      const detail: RecordingAsk = {
        id: String(node.attrs.id ?? ''),
        name: String(node.attrs.name ?? '') || 'Recording',
        pos,
        at: more,
        ...(keys ? { play: () => play.click() } : {}),
      };
      dom.dispatchEvent(new CustomEvent<RecordingAsk>('recording-ask', { bubbles: true, detail }));
    });

    const stopSound = () => {
      audio?.pause();
      audio?.removeAttribute('src');
      audio?.load();
      if (audio) donePlaying(audio);
      audio = null;
      known = null;
    };
    const show = () => {
      const name = String(node.attrs.name ?? '') || 'Recording';
      // Cut short where it is long: the pointer resting on it shows the whole.
      title.textContent = name;
      dom.title = name;
      dom.setAttribute('aria-label', name);
      line.setAttribute('aria-label', `Place in ${name}`);
      const id = String(node.attrs.id ?? '');
      if (id !== shown) {
        shown = id;
        stopSound();
        length = 0;
        trouble.textContent = '';
        play.disabled = line.disabled = speed.disabled = false;
        void source.facts(id).then((facts) => {
          if (gone || shown !== id) return;
          if (!facts) return cannot('Not on this computer');
          if (facts.seconds) {
            length ||= facts.seconds;
            draw();
          } else
            // Nothing says how long it is: the sound itself does.
            void ready().then(draw, () => undefined);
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
      stopEvent: (e: Event) => e.type !== 'dragstart' && e.target !== dom,
      ignoreMutation: () => true,
      destroy: () => {
        gone = true;
        stopSound();
      },
    };
  };
}
