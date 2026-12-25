/* Why a note was found, as the list and the search box show it, and what is said about special words the
   search does not know. Words of a note reach the page as text only, never as HTML. */

import { pieces, type Found } from '../../shared/search/found';
import { Icon } from '../ui/Icon';

export function Marked({ text }: { text: string }) {
  return (
    <>
      {pieces(text).map((p, i) =>
        p.mark ? (
          <mark key={i} className="found">
            {p.text}
          </mark>
        ) : (
          p.text
        ),
      )}
    </>
  );
}

const FROM = { picture: 'Found in a picture', tags: 'Found in a tag' } as const;

/** The words round the found one. A small sign says when they are not the words of the note itself. */
export function FoundText({ found }: { found: Found & { text: string } }) {
  return (
    <span>
      {found.in !== 'words' && (
        <span className="found-in" role="img" aria-label={FROM[found.in]} data-tip={FROM[found.in]}>
          <Icon name={found.in === 'picture' ? 'picture' : 'tag'} size={14} />
        </span>
      )}
      <Marked text={found.text} />
    </span>
  );
}

export function UnknownWords({ unknown, leftOut, total }: { unknown?: string[]; leftOut?: boolean; total: number }) {
  if (!unknown?.length) return null;
  const named = unknown.map((w) => `“${w}”`).join(', ');
  const one = unknown.length === 1;
  const then = leftOut
    ? `, so these are found without ${one ? 'it' : 'them'}.`
    : total
      ? `. ${one ? 'It is' : 'They are'} looked for as written.`
      : `, and no note has ${one ? 'it' : 'them'} as words.`;
  return (
    <p className="unknown-words" role="status">
      The search does not know {named}
      {then}
    </p>
  );
}
