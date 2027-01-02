/* The actions that only read. None of them changes a byte of the library, and each gives back at most a fixed
   amount; what is longer is asked for in parts. */

import { writeBlock } from '../../shared/agent/write';
import { existsSync } from 'node:fs';
import type { DocNode, NoteDoc } from '../../shared/doc/types';
import { spanOf } from '../../shared/search/parse';
import { CLOSE, OPEN } from '../../shared/search/found';
import { dayOf, isDay } from '../../shared/text/days';
import { blockIds, moment, nameOf, noteOf, notebookOf, short } from './content';
import { Refusal, type Action, type Deps } from './types';

/** So many letters of blocks in one answer at the most. */
export const READ_MOST = 40_000;
const id = { type: 'string' as const, minLength: 1, maxLength: 100 };
const DAYS = '^(today|yesterday|week|month|year|\\d{1,4}d|\\d{4}(-\\d{1,2}(-\\d{1,2})?)?)$';

/** A recording's length, as "12:03". */
const length = (seconds: number | undefined) =>
  seconds === undefined ? null : `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

const heldWhole = (block: DocNode): string | null => {
  const found: string[] = [];
  const visit = (n: DocNode) => {
    if (n.type === 'drawing') found.push('a drawing');
    if (n.type === 'contents') found.push('a contents list');
    if (n.type === 'recording') found.push('a recording');
    if (n.type === 'video') found.push('a video');
    if (n.marks?.some((m) => m.type === 'ink') || (n.type === 'picture' && Array.isArray(n.attrs?.ink) && n.attrs.ink.length)) found.push('pen marks'); // prettier-ignore
    n.content?.forEach(visit);
  };
  visit(block);
  return found.length
    ? `It holds ${[...new Set(found)].join(' and ')}: it can be moved or taken out, but not written over.`
    : null;
};

interface Part {
  block: string;
  markdown: string;
  fixed?: string;
  /** Only where the block is too long for one answer: which letters of it these are. */
  part?: { from: number; of: number };
}

/** The blocks from `from` ("3", or "3:40000" inside a long one), as many as fit, and where the rest begins. */
function blocksFrom(
  doc: NoteDoc,
  ids: string[],
  from: string,
  lengthOf: (file: string) => string | null,
): { blocks: Part[]; next?: string } {
  const [start = 0, inside = 0] = from.split(':').map(Number);
  const out: Part[] = [];
  let used = 0;
  for (let i = start; i < doc.content.length; i += 1) {
    const block = doc.content[i]!;
    const whole = writeBlock(block, lengthOf);
    const at = i === start ? inside : 0;
    const fixed = heldWhole(block);
    const rest = whole.length - at;
    if (used && used + rest > READ_MOST) return { blocks: out, next: String(i) };
    const more = fixed ? { fixed } : {};
    if (rest <= READ_MOST) {
      out.push({ block: ids[i]!, markdown: whole.slice(at), ...more, ...(at ? { part: { from: at, of: whole.length } } : {}) }); // prettier-ignore
      used += rest;
      continue;
    }
    // Too long for one answer: cut between whole letters.
    const near = new Intl.Segmenter().segment(whole.slice(at, at + READ_MOST + 20)).containing(READ_MOST);
    const cut = at + (near && near.index > 0 ? near.index : READ_MOST);
    out.push({ block: ids[i]!, markdown: whole.slice(at, cut), ...more, part: { from: at, of: whole.length } });
    return { blocks: out, next: `${i}:${cut}` };
  }
  return { blocks: out };
}

/** A picture may stand in a note though its file is not here: an old one that never came along, or one that was taken
    out of the folder. Null: it is here. */
const missing = (facts: { path: string } | null): string | null =>
  !facts ? 'Its file never came into Aven.' : existsSync(facts.path) ? null : 'Its file is gone from Aven’s library.';

const picturesIn = (node: DocNode, out: { id: string; caption: string }[]) => {
  if (node.type === 'picture' && node.attrs?.id) out.push({ id: String(node.attrs.id), caption: String(node.attrs.caption ?? '') }); // prettier-ignore
  node.content?.forEach((n) => picturesIn(n, out));
  return out;
};

export function readActions(deps: Deps): Action[] {
  const lib = () => deps.library();
  const notebookName = () =>
    new Map(
      lib()
        .notebooks()
        .map((b) => [b.id, b.name]),
    );
  const read = (name: string, words: string, properties: Record<string, object>, required: string[], run: (input: Record<string, unknown>) => Record<string, unknown>): Action => ({
    name,
    words,
    input: { type: 'object', properties: properties as never, required, additionalProperties: false },
    reads: true,
    destroys: false,
    run: async (_app, input) => ({ result: run(input) }),
  }); // prettier-ignore

  const search = read(
    'search_notes',
    'Finds notes by words in English or Hindi, a notebook, a tag, or the days they were changed or made, with a few words around each find. Example: {"words": "money bill", "notebook": "Polity"}. Words may hold "exact phrases" and -words to leave out. It changes nothing.',
    {
      words: { type: 'string', maxLength: 500 },
      notebook: { type: 'string', maxLength: 200, description: 'A name or an id.' },
      tag: { type: 'string', maxLength: 100 },
      changed: {
        type: 'string',
        maxLength: 20,
        pattern: DAYS,
        description: 'today, week, month, year, 7d, 2026, 2026-12 or 2026-12-27',
      },
      created: { type: 'string', maxLength: 20, pattern: DAYS },
      inTrash: { type: 'boolean', description: 'Search the trash instead.' },
      limit: { type: 'integer', minimum: 1, maximum: 50 },
    },
    [],
    (input) => {
      const spans = (['changed', 'created'] as const).flatMap((k) => {
        const value = input[k] as string | undefined;
        if (value === undefined) return [];
        if (!spanOf(value, Date.now())) throw new Refusal(`"${k}" is no day that there is.`);
        return [`${k === 'changed' ? 'updated' : 'created'}:${value}`];
      });
      const query = [String(input.words ?? ''), ...spans].join(' ').trim();
      if (query.length > 500) throw new Refusal('The words are too long: at most 500 letters are taken.');
      const where = {
        ...(query ? { query } : {}),
        ...(input.notebook ? { notebookId: notebookOf(lib(), String(input.notebook)).id } : {}),
        ...(input.tag ? { tag: String(input.tag).replace(/^#/, '') } : {}),
        ...(input.inTrash ? { trashed: true } : {}),
      };
      const found = lib().list(where, 'updated', Number(input.limit ?? 20));
      const books = notebookName();
      return {
        total: found.total,
        notes: found.notes.map((n) => ({
          id: n.id,
          title: nameOf(n),
          notebook: books.get(n.notebookId) ?? 'Inbox',
          tags: n.tags.slice(0, 20),
          changed: moment(n.updatedAt),
          ...(n.found?.text ? { around: short(n.found.text.replaceAll(OPEN, '').replaceAll(CLOSE, ''), 300) } : {}),
          ...(n.trashedAt === null ? {} : { inTrash: true }),
        })),
        ...(found.unknown?.length ? { notUnderstood: found.unknown } : {}),
      };
    },
  );

  const readNote = read(
    'read_note',
    `Reads one note: its facts (with "rev", which a change needs), then its blocks, each with its "block" id and Markdown, its comments, tasks and pictures. At most ${READ_MOST.toLocaleString('en-IN')} letters of blocks at a time: when the answer has "next", ask again with "from" set to it. An id that begins with "~" holds for this rev only. Words inside a <span data-comment> have a comment. Example: {"note": "…"}. It changes nothing.`,
    { note: id, from: { type: 'string', maxLength: 20, pattern: '^\\d{1,7}(:\\d{1,9})?$' } },
    ['note'],
    (input) => {
      const note = noteOf(lib(), input.note);
      const from = String(input.from ?? '0');
      const files = lib().filesInfo([...new Set(recordingsIn(note.doc))]);
      const part = blocksFrom(note.doc, blockIds(note.doc), from, (file) => length(files.find((f) => f.id === file)?.seconds)); // prettier-ignore
      const facts = {
        id: note.id,
        title: short(note.title, 2000),
        notebook: notebookName().get(note.notebookId) ?? 'Inbox',
        tags: note.tags.slice(0, 100),
        pinned: note.pinnedAt !== null,
        inTrash: note.trashedAt !== null,
        created: moment(note.createdAt),
        changed: moment(note.updatedAt),
        rev: note.rev,
      };
      if (from !== '0') return { ...facts, ...part };
      const comments = lib().comments(note.id);
      const pictures = picturesIn(note.doc, [])
        .slice(0, 100)
        .map((p) => {
          const seen = lib().pictureFacts(p.id);
          const gone = missing(seen);
          return { picture: p.id, ...(p.caption ? { caption: short(p.caption, 300) } : {}), ...(seen ? { width: seen.width, height: seen.height, ...(seen.words ? { wordsInIt: short(seen.words, 1000) } : {}) } : {}), ...(gone ? { missing: gone } : {}) }; // prettier-ignore
        });
      const linked = [...new Set(noteLinksIn(note.doc))].slice(0, 100);
      return {
        ...facts,
        linksTo: lib()
          .titles(linked)
          .map((t) => ({ id: t.id, title: short(t.name, 300) })),
        linkedFrom: lib()
          .linkedFrom(note.id, 100)
          .map((t) => ({ id: t.id, title: short(t.title || 'Untitled', 300) })),
        ...part,
        comments: comments.slice(0, 100).map((c) => ({ comment: c.id, on: short(c.quote, 300), text: short(c.text, 1000), done: c.doneAt !== null })), // prettier-ignore
        ...(comments.length > 100 ? { moreComments: comments.length - 100 } : {}),
        tasks: lib()
          .tasksOf(note.id)
          .map((t) => ({ task: t.id, text: short(t.text, 500), due: t.dueOn, done: t.done })),
        pictures,
      };
    },
  );

  const pictureOf: Action = {
    name: 'look_at_picture',
    words:
      'Shows a picture of a note, at most 1600 px on its long side. Give the note and the picture id from read_note. Example: {"note": "…", "picture": "…"}. It changes nothing.',
    input: {
      type: 'object',
      properties: { note: id, picture: id },
      required: ['note', 'picture'],
      additionalProperties: false,
    },
    reads: true,
    destroys: false,
    run: async (_app, input) => {
      const note = noteOf(lib(), input.note);
      if (picturesIn(note.doc, []).some((p) => p.id === input.picture)) {
        const gone = missing(lib().pictureFacts(String(input.picture)));
        if (gone) throw new Refusal(`That picture cannot be looked at. ${gone} The note itself is whole.`);
      }
      const file = lib().noteFile(note.id, String(input.picture));
      if (!file || !file.mime.startsWith('image/')) throw new Refusal('There is no such picture in that note.');
      const picture = await deps.shrink(String(input.picture), file.mime, file.path, file.width, file.height);
      if (!picture) throw new Refusal('That picture cannot be shown.');
      return { result: { picture: input.picture, width: file.width, height: file.height }, picture };
    },
  };

  const notebooks = read(
    'list_notebooks',
    'The notebooks, each with its space and how many notes it has. Example: {}. It changes nothing.',
    {},
    [],
    () => {
      const spaces = new Map(
        lib()
          .spaces()
          .map((s) => [s.id, s.name]),
      );
      return { notebooks: lib().notebooks().slice(0, 1000).map((b) => ({ id: b.id, name: b.name, space: b.spaceId ? (spaces.get(b.spaceId) ?? null) : null, notes: b.count })) }; // prettier-ignore
    },
  );
  const tags = read('list_tags', 'The tags, each with how many notes have it. A tag may stand inside another: "polity/constitution". Example: {}. It changes nothing.', {}, [], () => ({
    tags: lib().tags().slice(0, 2000).map((t) => ({ tag: t.path, notes: t.count })),
  })); // prettier-ignore
  const recent = read(
    'recent_notes',
    'The notes changed last, the newest first. Example: {"limit": 10}. It changes nothing.',
    { limit: { type: 'integer', minimum: 1, maximum: 50 } },
    [],
    (input) => {
      const books = notebookName();
      const list = lib().list({ byTimeOnly: true }, 'updated', Number(input.limit ?? 20));
      return { notes: list.notes.map((n) => ({ id: n.id, title: nameOf(n), notebook: books.get(n.notebookId) ?? 'Inbox', changed: moment(n.updatedAt) })) }; // prettier-ignore
    },
  );
  const due = read(
    'due_tasks',
    'The open tasks of the Tasks page: late ones, today\'s and those to come, then those without a day. With "until" (a day, as 2026-12-31) only those due by then. Example: {"until": "2026-12-31"}. It changes nothing.',
    { until: { type: 'string', maxLength: 10, pattern: '^\\d{4}-\\d\\d-\\d\\d$' } },
    [],
    (input) => {
      const until = input.until as string | undefined;
      if (until !== undefined && !isDay(until)) throw new Refusal('"until" is no day that there is.');
      const today = dayOf(Date.now());
      const open = lib()
        .tasks()
        .filter((t) => t.doneAt === null && (until === undefined || (t.dueOn !== null && t.dueOn <= until)))
        .sort((a, b) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999'));
      return {
        today,
        tasks: open.slice(0, 200).map((t) => ({ task: t.id, text: short(t.text, 500), due: t.dueOn, ...(t.dueOn && t.dueOn < today ? { late: true } : {}), ...(t.noteId ? { note: t.noteId } : {}) })), // prettier-ignore
        ...(open.length > 200 ? { more: open.length - 200 } : {}),
      };
    },
  );
  const history = read(
    'note_history',
    'The older texts Aven keeps of one note, the newest first, each with when and why. Example: {"note": "…"}. It changes nothing; the owner can bring one back in Aven.',
    { note: id },
    ['note'],
    (input) => {
      const note = noteOf(lib(), input.note);
      const all = lib().versions(note.id);
      return { versions: all.slice(0, 100).map((v) => ({ kept: moment(v.at), why: v.why, title: short(v.title, 300) })), ...(all.length > 100 ? { older: all.length - 100 } : {}) }; // prettier-ignore
    },
  );
  return [search, readNote, pictureOf, notebooks, tags, recent, due, history];
}

function recordingsIn(node: DocNode): string[] {
  const timed = node.type === 'recording' || node.type === 'video';
  const own = timed && node.attrs?.id ? [String(node.attrs.id)] : [];
  return [...own, ...(node.content ?? []).flatMap(recordingsIn)];
}
function noteLinksIn(node: DocNode): string[] {
  const own = node.type === 'noteLink' && node.attrs?.id ? [String(node.attrs.id)] : [];
  return [...own, ...(node.content ?? []).flatMap(noteLinksIn)];
}
