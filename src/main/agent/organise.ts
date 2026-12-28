/* The actions that put things where they belong: names, notebooks, tags, pins, the trash, tasks, comments that are
   done, pictures, taking a change back and showing a note. Nothing here deletes anything for good. */

import { shortId } from '../../shared/doc/ids';
import type { DocNode, NoteDoc } from '../../shared/doc/types';
import { imageOf } from '../files/sniff';
import { safeName } from '../files/names';
import { isDay } from '../../shared/text/days';
import { tagName } from '../../shared/text/tagName';
import { beside, blockIds, nameOf, noteOf, notebookOf, oneLine, short } from './content';
import { fresh } from './edit';
import { pictureBytes, PICTURE_MOST } from './picture';
import { undoPlan } from './undo';
import { Refusal, type Action, type Deps, type Input, type Plan, type Who } from './types';

const id = { type: 'string' as const, minLength: 1, maxLength: 100 };
const rev = { type: 'integer' as const, minimum: 0, maximum: Number.MAX_SAFE_INTEGER, description: 'The "rev" that read_note gave.' }; // prettier-ignore
const tag = { type: 'string' as const, minLength: 1, maxLength: 100 };

/** A change that leaves the words as they are. */
const mark = (work: () => Record<string, unknown>): Plan => ({ kind: 'other', commit: () => ({ result: work() }) });

export function organiseActions(deps: Deps): Action[] {
  const lib = () => deps.library();
  const action = (name: string, words: string, properties: Record<string, object>, required: string[], run: Action['run'], destroys = false): Action => ({
    name,
    words,
    input: { type: 'object', properties: properties as never, required, additionalProperties: false },
    reads: false,
    destroys,
    run,
  }); // prettier-ignore
  const onNote = (plan: (who: Who, input: Input) => Plan, trash = false): Action['run'] => async (who, input) => ({
    result: await deps.change(who, noteOf(lib(), input.note).id, () => plan(who, input), trash),
  }); // prettier-ignore
  const titleOf = (noteId: string) => short(nameOf(noteOf(lib(), noteId)), 80);

  const rename = action(
    'rename_note',
    'Gives a note another title. Example: {"note": "…", "rev": 4, "title": "Money bills"}. It changes no words of the note.',
    { note: id, rev, title: { type: 'string', maxLength: 300 } },
    ['note', 'rev', 'title'],
    onNote((who, input) => {
      const note = fresh(deps, input.note, input.rev);
      const title = oneLine(String(input.title), 'A title');
      if (title === note.title) throw new Refusal('The note has that title already.');
      return {
        kind: 'text',
        rev: note.rev,
        base: note.doc,
        next: note.doc,
        title,
        commit: (doc) => {
          const done = lib().aiText(who, 'rename_note', note.id, note.rev, { doc, title }, `Renamed it from “${short(nameOf(note), 80)}”`, undefined, beside(doc, note.doc)); // prettier-ignore
          return { rev: done.rev, result: { change: done.change, note: note.id, rev: done.rev } };
        },
      };
    }),
    true,
  );
  const move = action(
    'move_note',
    'Moves a note to another notebook. Example: {"note": "…", "notebook": "Geography"}. It does not move it to the trash.',
    { note: id, notebook: { type: 'string', minLength: 1, maxLength: 200, description: 'A name or an id.' } },
    ['note', 'notebook'],
    onNote((who, input) => {
      const to = notebookOf(lib(), String(input.notebook));
      return mark(() => ({ change: lib().aiMove(who, String(input.note), to.id, `Moved it to “${short(to.name, 80)}”`), note: input.note })); // prettier-ignore
    }),
    true,
  );
  const tagged = (name: 'tag_note' | 'untag_note', words: string) =>
    action(
      name,
      words,
      { note: id, tag },
      ['note', 'tag'],
      onNote((who, input) => {
        const wanted = tagName(oneLine(String(input.tag), 'A tag'));
        if (!wanted) throw new Refusal('The tag is empty.');
        const noteId = String(input.note);
        return mark(() => ({
          change: name === 'tag_note' ? lib().aiTag(who, noteId, wanted, `Added the tag #${wanted}`) : lib().aiUntag(who, noteId, wanted, `Took off the tag #${wanted}`), // prettier-ignore
          note: noteId,
        }));
      }),
      name === 'untag_note',
    );
  const pin = action(
    'pin_note',
    'Pins a note so that it stands on top of its lists; "on": false takes the pin off. Example: {"note": "…"}. It changes no words.',
    { note: id, on: { type: 'boolean' } },
    ['note'],
    onNote((who, input) => {
      const on = input.on !== false;
      return mark(() => ({ change: lib().aiPin(who, String(input.note), on, on ? 'Pinned it' : 'Took off the pin'), note: input.note })); // prettier-ignore
    }),
  );
  const trash = action(
    'delete_note',
    'Moves a note into the trash, from where restore_note or the owner brings it back. Example: {"note": "…"}. Nothing is ever deleted for good, and the trash cannot be emptied.',
    { note: id },
    ['note'],
    onNote((who, input) => mark(() => ({ change: lib().aiTrash(who, String(input.note), 'Moved it to the trash'), note: input.note })), true), // prettier-ignore
    true,
  );
  const restore = action(
    'restore_note',
    'Brings a note back out of the trash. Example: {"note": "…"}. search_notes with "inTrash" finds those in it. It changes no words.',
    { note: id },
    ['note'],
    onNote((who, input) => mark(() => ({ change: lib().aiRestore(who, String(input.note), 'Brought it back from the trash'), note: input.note }))), // prettier-ignore
  );

  const addTask = action(
    'add_task',
    'Adds a task to the Tasks page, with a day if wanted (as 2026-12-31), for a note if one is named. Example: {"text": "Revise Article 110", "day": "2026-12-31"}. It adds nothing inside a note; for a to-do in a note use edit_note with "- [ ] …".',
    { text: { type: 'string', minLength: 1, maxLength: 1000 }, day: { type: 'string', maxLength: 10, pattern: '^\\d{4}-\\d\\d-\\d\\d$' }, note: id }, // prettier-ignore
    ['text'],
    async (who, input) => {
      const text = oneLine(String(input.text), 'A task');
      if (!text) throw new Refusal('The task is empty.');
      if (input.day !== undefined && !isDay(input.day)) throw new Refusal('"day" is no day that there is.');
      const noteId = input.note === undefined ? null : noteOf(lib(), input.note).id;
      const made = lib().aiTask(who, text, (input.day as string | undefined) ?? null, noteId, `Added the task “${short(text, 80)}”`); // prettier-ignore
      deps.wrote(noteId);
      return { result: made };
    },
  );
  const tick = action(
    'tick_task',
    'Ticks a task of the Tasks page as done; "done": false takes the tick off. Example: {"task": "…"}. It removes no task.',
    { task: id, done: { type: 'boolean' } },
    ['task'],
    async (who, input) => {
      const task = lib().aiTaskOf(String(input.task));
      if (!task) throw new Refusal('There is no such task.');
      const done = input.done !== false;
      const change = lib().aiTick(who, task.id, done, `${done ? 'Ticked' : 'Took the tick off'} the task “${short(task.text, 80)}”`); // prettier-ignore
      deps.wrote(task.noteId);
      return { result: { change, task: task.id } };
    },
    true,
  );
  const commentDone = action(
    'comment_done',
    'Marks a comment as done, or with "done": false as open again. Example: {"comment": "…"}. It removes no comment and changes no words.',
    { comment: id, done: { type: 'boolean' } },
    ['comment'],
    async (who, input) => {
      const comment = lib().aiCommentOf(String(input.comment));
      if (!comment) throw new Refusal('There is no such comment.');
      const done = input.done !== false;
      const result = await deps.change(
        who,
        comment.noteId,
        () =>
        mark(() => ({ change: lib().aiCommentDone(who, comment.id, done, done ? 'Marked a comment done' : 'Opened a comment again'), comment: comment.id })), // prettier-ignore
      );
      return { result };
    },
    true,
  );

  const picture = action(
    'add_picture',
    'Puts a picture into a note, after a block or at its end. Give one of: "url" (a web address of a picture), "data" (the picture in base64), or "file" (the whole path of a picture in the Pictures, Downloads, Desktop or Documents folder of this computer). An app that came online cannot give "file", and "url" only where the owner allows it. PNG, JPEG, GIF, WebP, BMP or SVG, 20 MB at most; sent as "data" 700 KB at most. Example: {"note": "…", "rev": 4, "url": "https://…/map.png", "caption": "The monsoon"}. It takes no file from anywhere else on the computer, and changes no words.',
    {
      note: id,
      rev,
      after: { ...id, description: 'A block id; without it, at the end.' },
      url: { type: 'string', maxLength: 2000 },
      // Held against base64 once it is read: a pattern over 27 million signs takes longer than a tenth of a second.
      data: { type: 'string', maxLength: Math.ceil((PICTURE_MOST * 4) / 3) + 4 },
      file: { type: 'string', maxLength: 1000 },
      caption: { type: 'string', maxLength: 500 },
    },
    ['note', 'rev'],
    async (who, input) => {
      // Held before anything is fetched or kept: a change that would be refused is refused first.
      const note = fresh(deps, input.note, input.rev);
      if (input.after !== undefined && !blockIds(note.doc).includes(String(input.after))) throw new Refusal('There is no block with that id. Read the note again.'); // prettier-ignore
      // An online app has no business knowing what lies on this computer, or making it ask an address on the web.
      if (who.door === 'online' && input.file !== undefined) throw new Refusal('An app that came online cannot give a file of this computer. Send the picture as "data".'); // prettier-ignore
      const refused = deps.noWebPictures(who, input.url === undefined ? [] : [String(input.url)]);
      if (refused) throw new Refusal(refused);
      const got = await pictureBytes(deps, who, input);
      const kind = imageOf(got.bytes);
      if (!kind) throw new Refusal('That is no picture that a note can show.');
      const caption = input.caption === undefined ? '' : oneLine(String(input.caption), 'A caption');
      const fileId = await deps.keepPicture(got.bytes, safeName(got.name, 'picture'), got.from);
      const result = await deps.change(who, note.id, () => picturePlan(who, input, fileId, caption));
      return { result };
    },
  );
  function picturePlan(who: Who, input: Input, fileId: string, caption: string): Plan {
    const note = fresh(deps, input.note, input.rev);
    const content = [...note.doc.content];
    let at = content.length;
    if (input.after !== undefined) {
      const found = blockIds(note.doc).indexOf(String(input.after));
      if (found < 0) throw new Refusal('There is no block with that id. Read the note again.');
      at = found + 1;
    } else {
      // Before the empty lines at the end, not after them.
      while (at && content[at - 1]!.type === 'paragraph' && !content[at - 1]!.content?.length) at -= 1;
    }
    const block: DocNode = { type: 'paragraph', attrs: { bid: shortId() }, content: [{ type: 'picture', attrs: { id: fileId, caption } }] }; // prettier-ignore
    content.splice(at, 0, block);
    const next: NoteDoc = { ...note.doc, content };
    return {
      kind: 'text',
      rev: note.rev,
      base: note.doc,
      next,
      commit: (doc) => {
        const done = lib().aiText(who, 'add_picture', note.id, note.rev, { doc }, 'Added a picture', undefined, beside(doc, next)); // prettier-ignore
        return { rev: done.rev, result: { change: done.change, note: note.id, rev: done.rev, picture: fileId, block: block.attrs!.bid } }; // prettier-ignore
      },
    };
  }

  const undo = action(
    'undo_change',
    'Takes back one change you made, by its "change" id. Example: {"change": "…"}. A note changed since keeps what was written after. It takes back no other app\'s changes.',
    { change: id },
    ['change'],
    async (who, input) => {
      const { noteId, trash: trashes, plan } = undoPlan(deps, String(input.change), who);
      if (noteId) return { result: await deps.change(who, noteId, plan, trashes) };
      const made = plan();
      const outcome = made.kind === 'other' ? made.commit() : made.commit(made.next);
      deps.wrote(null);
      return { result: outcome.result };
    },
    true,
  );
  const show: Action = {
    name: 'show_note',
    words:
      'Opens a note in Aven\'s window, once the owner is not typing there. Example: {"note": "…"}. It changes nothing.',
    input: { type: 'object', properties: { note: id }, required: ['note'], additionalProperties: false },
    reads: true,
    destroys: false,
    run: async (_who, input) => {
      const note = noteOf(lib(), input.note);
      await deps.show(note.id);
      return { result: { shown: note.id, title: titleOf(note.id) } };
    },
  };

  return [rename, move, tagged('tag_note', 'Adds a tag to a note; a tag may stand inside another with "/". Example: {"note": "…", "tag": "polity/parliament"}. It changes no words.'), tagged('untag_note', 'Takes a tag off a note. Example: {"note": "…", "tag": "revise"}. It changes no words; the tag stays in Aven for other notes.'), pin, trash, restore, addTask, tick, commentDone, picture, undo, show]; // prettier-ignore
}
