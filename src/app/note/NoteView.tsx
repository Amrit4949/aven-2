/* One open note: strip, tools, page, footer. */

import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { setSpaced } from '../../editor/plugins/hindiSpacing';
import { dropAtEnd } from '../../editor/plugins/paste';
import { spacingOf } from '../../shared/doc/look';
import { EditorContent, useEditorState } from '@tiptap/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { onContentsLine } from '../../editor/plugins/contentsView';
import { penKey } from '../../editor/pen/penLayer';
import { COMMANDS } from '../../editor/commands/registry';
import type { Note } from '../../main/library/library';
import { keyName } from '../../shared/text/keyName';
import { notePane, useApp } from '../state/app';
import { usualSize } from '../state/writing';
import { library } from '../state/library';
import { restoreNotes } from '../state/actions';
import { Button } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { Popover, useMenu } from '../ui/layers';
import { CommentList } from './CommentList';
import { DrawingTools } from './DrawingTools';
import { Comments } from './Comments';
import { ContentsMenu } from './ContentsMenu';
import { EditMenu } from './EditMenu';
import { FindBar } from './FindBar';
import { copyLinkAt } from './headingLink';
import { HeadingLinkButton } from './HeadingLinkButton';
import { noRoom } from './toTop';
import { HelperBox } from './HelperBox';
import { openHelper } from './helperOpen';
import { isReady } from '../state/helper';
import { LinkBox } from './LinkBox';
import { LinkedFrom } from './LinkedFrom';
import { LinkPicker } from './LinkPicker';
import { Outline } from './Outline';
import { Lit } from './Lit';
import { PenBar } from './PenBar';
import { PictureTools } from './PictureTools';
import { RecordingTools } from '../voice/RecordingTools';
import { VideoTools } from './VideoTools';
import { SelectionBar } from './SelectionBar';
import { TableMenu } from './TableMenu';
import { Toolbar } from './Toolbar';
import { nextNoteSize, TopBar } from './TopBar';
import { useArrive } from './useArrive';
import { useNoteLinks } from './useNoteLinks';
import { useOpenNote } from './useOpenNote';
import { WebBar } from './WebBar';
import { WordCount } from './WordCount';

export function NoteView({ editor }: { editor: Editor }) {
  const { note, change, reload, write } = useOpenNote(editor);
  const drawing = useEditorState({ editor, selector: ({ editor: e }) => Boolean(penKey.getState(e.state)?.on) });
  const scroll = useRef<HTMLDivElement>(null);
  const id = note?.id;
  useEffect(() => {
    notePane.scrolled = () => scroll.current?.scrollTop ?? 0;
  }, []);
  useEffect(() => {
    if (!scroll.current) return;
    noRoom(scroll.current);
    scroll.current.scrollTo(0, 0);
  }, [id]);
  // After the line above, so that a note opened at a place stays there.
  useArrive(editor, id);
  useNoteLinks(editor, note);

  // The find bar belongs to the note it was opened in.
  const [finding, setFinding] = useState<{ id: string; replace: boolean } | null>(null);
  const page = note?.page ?? {};
  // After the note is in the editor: in a note with letter spacing its Hindi is marked, to be left as it is.
  const spacing = spacingOf(page);
  useEffect(() => setSpaced(editor, spacing > 0), [editor, id, spacing]);
  const dialog = useApp((s) => s.dialog);
  const trashed = note !== null && note.trashedAt !== null;
  const copyHeading = note && !trashed ? (pos: number) => copyLinkAt(editor, note, pos, write) : undefined;
  // A line of a contents list goes to its heading as a link to it does, and Back comes back.
  const goToHeading = useCallback((bid: string) => id && useApp.getState().openHeading(id, bid), [id]);
  useEffect(() => onContentsLine(editor, goToHeading), [editor, goToHeading]);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!note || e.isComposing) return;
      const name = keyName(e);
      if (name === 'ctrl+f' || name === 'ctrl+h') {
        if (useApp.getState().dialog) return;
        e.preventDefault();
        // Already open, it hears the key itself.
        setFinding((f) => (f?.id === note.id ? f : { id: note.id, replace: name === 'ctrl+h' }));
        return;
      }
      if (name === 'ctrl+j' && isReady() && !useApp.getState().dialog && note.trashedAt === null) {
        e.preventDefault();
        openHelper(editor, note.id, true);
        return;
      }
      // In the note the editor hears it. A note just opened from the list, or one in the trash, has not got the focus.
      if (name === 'ctrl+shift+a' && !e.defaultPrevented && !useApp.getState().dialog) {
        e.preventDefault();
        editor.commands.toggleAnswers();
        return;
      }
      // Ctrl+= and Ctrl+- change this note's letters, never the zoom of the page: the lines always fit the window.
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      const by = e.key === '=' || e.key === '+' ? 1 : e.key === '-' ? -1 : e.key === '0' ? 0 : null;
      if (by === null) return;
      e.preventDefault();
      // A note that says no size is at its own usual one: Ctrl+0 leaves it so.
      if (!by && note.page.size === undefined) return;
      change({ page: { ...note.page, size: by ? nextNoteSize(note.page.size ?? 16, by) : usualSize() } });
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [editor, note, change]);

  return (
    <section className="note-view" aria-label="Note" data-empty={note ? undefined : ''}>
      {note && (
        <TopBar
          editor={editor}
          note={note}
          change={change}
          reload={reload}
          write={write}
          find={() => {
            setFinding((f) => (f?.id === note.id ? f : { id: note.id, replace: false }));
            // Open already, it is given the caret.
            requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.find-bar input')?.focus());
          }}
        />
      )}
      {trashed ? (
        <div className="trash-bar" role="status">
          <Icon name="trash" size={16} />
          <span>This note is in the trash</span>
          <Button kind="secondary" label="Restore" onClick={() => void restoreNotes([note.id])} />
        </div>
      ) : drawing ? (
        <PenBar editor={editor} />
      ) : (
        <Toolbar editor={editor} />
      )}
      <div className="note-scroll" ref={scroll}>
        {note && finding?.id === note.id && (
          <FindBar
            key={note.id}
            editor={editor}
            replace={finding.replace}
            readOnly={trashed}
            onClose={() => setFinding(null)}
          />
        )}
        {note && !trashed && <WebBar editor={editor} />}
        <div
          className="page"
          data-width={page.width ?? 'standard'}
          data-paper={page.paper ?? 'blank'}
          data-font={page.font ?? 'sans'}
          data-spaced={spacing ? '' : undefined}
          data-room={page.room === 'more' ? 'more' : undefined}
          style={
            {
              '--note-size': `${page.size ?? 16}px`,
              '--note-spacing': `${spacing / 100}em`,
            } as React.CSSProperties
          }
          onMouseDown={(e) => toEnd(e, editor)}
          onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
          onDrop={(e) => {
            if (e.defaultPrevented || !e.dataTransfer.files.length) return;
            e.preventDefault();
            dropAtEnd(editor, [...e.dataTransfer.files]);
          }}
        >
          <textarea
            className="note-title"
            rows={1}
            placeholder="Title"
            aria-label="Title"
            value={note?.title ?? ''}
            readOnly={trashed}
            onChange={(e) => change({ title: e.target.value.replace(/\n/g, ' ') })}
            onKeyDown={(e) => intoPage(e, editor)}
          />
          {copyHeading && !drawing && <HeadingLinkButton key={note!.id} editor={editor} copy={copyHeading} />}
          <EditorContent editor={editor} className="note-holder" />
          {note && <LinkedFrom key={note.id} id={note.id} />}
        </div>
        {/* Room a press on a heading's link may need under the note (toTop.ts). */}
        <div className="arrive-room" aria-hidden="true" />
      </div>
      {note && <Footer editor={editor} note={note} reload={reload} write={write} />}
      {note && <Comments key={note.id} editor={editor} noteId={note.id} readOnly={trashed} />}
      {note && dialog === 'comments' && <CommentList editor={editor} noteId={note.id} readOnly={trashed} />}
      {note && dialog === 'outline' && <Outline editor={editor} copy={copyHeading} />}
      {note && <PictureTools key={`pictures-${note.id}`} editor={editor} readOnly={trashed} />}
      {note && <RecordingTools key={`recordings-${note.id}`} editor={editor} readOnly={trashed} />}
      {note && <VideoTools key={`videos-${note.id}`} editor={editor} readOnly={trashed} />}
      {note && <DrawingTools key={`drawings-${note.id}`} editor={editor} readOnly={trashed} />}
      {note && <EditMenu key={`edit-${note.id}`} editor={editor} readOnly={trashed} copyHeading={copyHeading} />}
      {note && <ContentsMenu key={`contents-${note.id}`} editor={editor} go={goToHeading} />}
      <Lit editor={editor} />
      {!trashed && (
        <>
          <SelectionBar editor={editor} />
          <LinkBox editor={editor} />
          {note && <LinkPicker key={note.id} editor={editor} note={note} write={write} />}
          <TableMenu editor={editor} />
          {note && <HelperBox editor={editor} noteId={note.id} title={note.title} />}
        </>
      )}
    </section>
  );
}

/** Enter or the down key in the title goes into the note. */
function intoPage(e: React.KeyboardEvent<HTMLTextAreaElement>, editor: Editor): void {
  if (e.nativeEvent.isComposing) return;
  const atEnd = e.currentTarget.selectionStart === e.currentTarget.value.length;
  if (e.key !== 'Enter' && !(e.key === 'ArrowDown' && atEnd)) return;
  e.preventDefault();
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.atStart(editor.state.doc)));
  editor.view.focus();
}
/** A press on the empty page below the note puts the caret at its end. */
function toEnd(e: React.MouseEvent, editor: Editor): void {
  if (e.target !== e.currentTarget || e.clientY < editor.view.dom.getBoundingClientRect().bottom) return;
  e.preventDefault();
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.atEnd(editor.state.doc)));
  editor.view.focus();
}

interface FootProps {
  editor: Editor;
  note: Note;
  reload: () => Promise<void>;
  write: () => Promise<void>;
}
function Footer({ editor, note, reload, write }: FootProps) {
  const saving = useApp((s) => s.saving);
  const add = useMenu();
  if (note.trashedAt !== null)
    return (
      <footer className="note-foot">
        {note.tags.map((t) => (
          <span className="chip" key={t}>
            #{t}
          </span>
        ))}
        <span className="grow" />
        <WordCount editor={editor} noteId={note.id} />
      </footer>
    );
  return (
    <footer className="note-foot">
      {note.tags.map((t) => (
        <span className="chip" key={t}>
          #{t}
          <button
            type="button"
            aria-label={`Take off #${t}`}
            onClick={() => void library.removeTag(note.id, t).then(reload)}
          >
            <Icon name="close" size={14} />
          </button>
        </span>
      ))}
      <button type="button" className="chip chip-add" onClick={add.toggle}>
        <Icon name="tag" size={14} />
        Add tag
      </button>
      {add.anchor && (
        <Popover at={add.anchor} onClose={add.close} placement="top-start">
          <TagBox
            note={note}
            write={write}
            done={async () => {
              add.close();
              await reload();
            }}
          />
        </Popover>
      )}
      <span className="grow" />
      <HiddenMarks editor={editor} />
      <WordCount editor={editor} noteId={note.id} />
      <span className={`save-state is-${saving}`} role="status">
        {saving === 'saved' ? (
          <>
            <Icon name="check" size={14} />
            All changes saved
          </>
        ) : saving === 'saving' ? (
          'Saving…'
        ) : (
          <>
            <Icon name="warning" size={14} />
            Not saved yet. Trying again
          </>
        )}
      </span>
    </footer>
  );
}

/** Said while pen marks are hidden, so that one does not think them gone. */
function HiddenMarks({ editor }: { editor: Editor }) {
  const hidden = useEditorState({ editor, selector: ({ editor: e }) => Boolean(penKey.getState(e.state)?.hide) });
  if (!hidden) return null;
  return (
    <button type="button" className="chip chip-add" onClick={() => COMMANDS.hideMarks.run(editor)}>
      <Icon name="eye" size={14} />
      Pen marks hidden. Show
    </button>
  );
}

function TagBox({ note, write, done }: { note: Note; write: () => Promise<void>; done: () => Promise<void> }) {
  const tags = useApp((s) => s.tags);
  const input = useRef<HTMLInputElement>(null);
  const add = (tag: string) =>
    void write()
      .then(() => library.addTag(note.id, tag))
      .then(done);
  return (
    <form
      className="box"
      onSubmit={(e) => {
        e.preventDefault();
        if (input.current?.value.trim()) add(input.current.value);
      }}
    >
      <div className="field">
        <Icon name="tag" size={16} />
        <input
          ref={(el) => {
            input.current = el;
            el?.focus();
          }}
          placeholder="Name of the tag"
          aria-label="Tag"
          list="tag-names"
        />
      </div>
      <div className="tag-cloud">
        {tags
          .filter((t) => !note.tags.includes(t.path))
          .slice(0, 12)
          .map((t) => (
            <button type="button" className="chip" key={t.path} onClick={() => add(t.path)}>
              #{t.path}
            </button>
          ))}
      </div>
    </form>
  );
}
