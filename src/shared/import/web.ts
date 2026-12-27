/* "Bring in a web page": what the window and the main process tell each other. */

import type { DocNode } from '../doc/types';

export type WebTrouble =
  'address' | 'private' | 'gone' | 'refused' | 'slow' | 'large' | 'unreachable' | 'not-page' | 'scripts' | 'stopped';

export const WEB_TROUBLE: Record<WebTrouble, string> = {
  address: 'That is no web address. It begins with http:// or https://.',
  private: 'That address is on this computer or its own network. Aven only fetches pages of the web.',
  gone: 'There is no page at that address.',
  refused: 'The site did not give the page.',
  slow: 'The page took longer than 20 seconds.',
  large: 'The page is larger than 10 MB.',
  unreachable: 'The site could not be reached. Is there internet?',
  'not-page': 'That address does not lead to a web page.',
  scripts:
    'This page shows nothing without its scripts, which Aven does not run. Open it in your browser, choose the words, copy them, and paste them into a note.',
  stopped: 'Stopped.',
};

/** What would be kept, before anything is written. */
export interface WebPreview {
  id: string;
  url: string;
  title: string;
  blocks: DocNode[];
  pictures: number;
  /** A note of this address is in the library already. */
  already: boolean;
  /** Only a little of it shows without its scripts. */
  little: boolean;
}

export type WebLook = { ok: true; preview: WebPreview } | { ok: false; why: WebTrouble };

export interface WebKept {
  ok: boolean;
  noteId: string | null;
  pictures: number;
  /** Pictures that did not come: their places hold words. */
  lost: number;
}
