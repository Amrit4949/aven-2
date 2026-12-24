/* The one shape a note's content has everywhere: the editor, the database, the
   importer, export and search. It is ProseMirror's JSON, typed. */

export type MarkName =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'code'
  | 'highlight'
  | 'textStyle'
  | 'superscript'
  | 'subscript'
  | 'link'
  | 'comment'
  | 'ring'
  | 'ink';

export interface DocMark {
  type: MarkName;
  attrs?: Record<string, unknown>;
}

export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: DocMark[];
  text?: string;
}

export interface NoteDoc extends DocNode {
  type: 'doc';
  content: DocNode[];
}

export const emptyDoc = (): NoteDoc => ({ type: 'doc', content: [{ type: 'paragraph' }] });

export type CalloutKind = 'note' | 'tip' | 'warning' | 'question';
export type HighlightColour = 'yellow' | 'green' | 'blue' | 'pink' | 'orange';
/** Plain typed text as a note: one paragraph for each line. */
export const textDoc = (text: string): NoteDoc => ({
  type: 'doc',
  content: text.split('\n').map((t) => ({ type: 'paragraph', ...(t ? { content: [{ type: 'text', text: t }] } : {}) })),
});
