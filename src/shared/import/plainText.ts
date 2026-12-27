/* A text file as a note: a paragraph for each line, and lines that a PDF or an old program broke are mended, as
   "Tidy up" does for a paste. */

import { mended } from '../paste/broken';
import { plainBlocks } from '../paste/plain';
import { stemOf, type Incoming } from './types';

export function readText(text: string, name: string): Incoming {
  const blocks = plainBlocks(text.replace(/^\uFEFF/, '').replace(/[\u2028\u2029\u0085]/g, '\n'));
  return {
    title: stemOf(name),
    blocks: mended(blocks) ?? blocks,
    refs: [],
    tags: [],
    createdAt: null,
    updatedAt: null,
    url: null,
    clip: false,
    pinned: false,
    trashed: false,
    troubles: [],
  };
}
