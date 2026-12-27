/* The hidden page that notes are printed from. The main process hands it one note after another and then prints
   it. It has no bridge: it can neither read nor write anything by itself. */

import '../app/styles/tokens.css';
import '../app/styles/note.css';
import './print.css';
import './page.css';
import type { PrintPageCalls } from '../shared/print';
import { Paper } from './render';

let paper: Paper | null = null;

const calls: PrintPageCalls = {
  start: (head, options) => {
    // The name of the PDF: never empty, or the address of this page would stand there.
    document.title = head.title.trim() || 'Notes';
    paper = new Paper(head, options, { fileUrl: (id) => `/file/${encodeURIComponent(id)}` });
    document.body.replaceChildren(paper.el);
  },
  add: (note) => paper?.add(note),
  finish: async () => {
    paper?.finish();
    await paper?.ready();
  },
};

Object.assign(window, { printPage: calls });
