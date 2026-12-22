/* Made-up study notes for tests, for `npm run dev` and for pictures of the app.
   Nobody's real notes may ever be used here. The facts are general knowledge. */

import type { Library } from '../../src/main/library/library';
import type { DocMark, DocNode, NoteDoc } from '../../src/shared/doc/types';
import { packPoints } from '../../src/shared/ink/points';
import { readBody } from '../../src/shared/legacy/markdown';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Puts marks on words that are already in a note: what a pen or a button would have done. */
function mark(doc: NoteDoc, words: string, ...marks: DocMark[]): NoteDoc {
  let done = false;
  const visit = (n: DocNode): DocNode[] => {
    const at = !done && n.type === 'text' ? (n.text ?? '').indexOf(words) : -1;
    if (at < 0) return [n.content ? { ...n, content: n.content.flatMap(visit) } : n];
    done = true;
    const text = n.text as string;
    const part = (t: string, more: DocMark[] = []): DocNode[] =>
      t ? [{ type: 'text', text: t, ...(n.marks || more.length ? { marks: [...(n.marks ?? []), ...more] } : {}) }] : [];
    return [...part(text.slice(0, at)), ...part(words, marks), ...part(text.slice(at + words.length))];
  };
  const next = { ...doc, content: doc.content.flatMap(visit) };
  if (!done) throw new Error(`"${words}" is not in the note`);
  return next;
}
const line = (color: string): DocMark => ({ type: 'underline', attrs: { color } });
const ring = (color = 'red'): DocMark => ({ type: 'ring', attrs: { color } });
const tick = (color = 'green', x = -1.5): DocMark => {
  const p = [
    [0, 0.62],
    [0.12, 0.78],
    [0.27, 1.02],
    [0.36, 1.08],
    [0.47, 0.82],
    [0.68, 0.4],
    [0.92, 0.04],
    [1.15, -0.22],
  ] as const;
  return {
    type: 'ink',
    attrs: {
      id: `t${words(x)}`,
      color,
      strokes: [
        {
          tool: 'pen',
          size: 2,
          pts: packPoints(
            p.map(([a, b], i) => ({ x: x + a, y: b, p: 0.45 + i * 0.03 })),
            100,
          ),
        },
      ],
    },
  };
};
let made = 0;
const words = (x: number) => `${(made += 1)}${Math.abs(x)}`;

const svg = (w: number, h: number, inside: string) =>
  new TextEncoder().encode(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Segoe UI, Archivo, sans-serif">${inside}</svg>`,
  );
/** A teaching slide: how a nephron is arranged. */
export const nephronSlide = svg(
  1200,
  640,
  `<rect width="1200" height="640" fill="#f7f4ec"/><text x="60" y="84" font-size="40" font-weight="700" fill="#26364a">The nephron, in order</text>
  <g fill="none" stroke="#b9482f" stroke-width="16" stroke-linecap="round"><path d="M250 250a62 62 0 1 1-96 4"/><path d="M262 214c50-34 92 26 58 58s26 74 66 46 36-74 82-52"/><path d="M468 266v214a46 46 0 0 0 92 0V262"/><path d="M560 262c10-54 72-54 74-8s70 44 74-4 66-46 82-8"/><path d="M790 242v300"/></g><circle cx="202" cy="226" r="34" fill="#e7a08c"/>
  <g font-size="25" fill="#26364a"><text x="70" y="390">Bowman's capsule</text><text x="300" y="180">Proximal tubule</text><text x="430" y="580">Loop of Henle</text><text x="590" y="180">Distal tubule</text><text x="820" y="430">Collecting duct</text></g>
  <g font-size="23" fill="#5b6b7d"><text x="890" y="230">Filter → reabsorb</text><text x="890" y="266">→ secrete → excrete</text></g>`,
);
/** A rough map of the two arms of the southwest monsoon. */
export const monsoonSlide = svg(
  1200,
  620,
  `<rect width="1200" height="620" fill="#e8f0f4"/><path d="M430 90l120-30 90 34 120-6 96 60-60 48-74 6-40 86-70 60-50 120-46 96-44-104-34-120-60-44-34-66z" fill="#efe6cf" stroke="#b9a878" stroke-width="3"/>
  <g fill="none" stroke="#2f6fb5" stroke-width="12" stroke-linecap="round"><path d="M250 560c60-90 110-130 186-190"/><path d="M300 470c50-60 80-90 130-120"/><path d="M800 580c10-110 0-190-30-290"/><path d="M880 520c-10-120-30-190-80-260"/></g>
  <g font-size="28" font-weight="600" fill="#1f4b7a"><text x="60" y="440">Arabian Sea arm</text><text x="850" y="600">Bay of Bengal arm</text></g><text x="60" y="80" font-size="38" font-weight="700" fill="#26364a">Two arms, one monsoon</text>`,
);

export function fill(lib: Library, now = Date.now()): Record<string, string> {
  const prelims = lib.saveSpace({ name: 'Prelims' }).id;
  const mains = lib.saveSpace({ name: 'Mains' }).id;
  const book = (name: string, spaceId: string | null = null) => lib.saveNotebook({ name, spaceId }).id;
  const polity = book('Polity', prelims);
  const geography = book('Geography', prelims);
  const economy = book('Economy', prelims);
  const ethics = book('Ethics', mains);
  const society = book('Essay', mains);
  const science = book('Science & Tech');
  const picture = (bytes: Uint8Array, name: string, width: number, height: number) =>
    lib.addFile(bytes, { kind: 'picture', name, mime: 'image/svg+xml', width, height }).id;
  const nephron = picture(nephronSlide, 'Nephron', 1200, 640);
  const monsoon = picture(monsoonSlide, 'Monsoon', 1200, 620);
  const read = (md: string, files: string[] = []) => {
    const doc = readBody(md.trim());
    const swap = (n: DocNode): DocNode =>
      n.type === 'picture'
        ? { ...n, attrs: { ...n.attrs, id: files.shift() } }
        : n.content
          ? { ...n, content: n.content.map(swap) }
          : n;
    return { ...doc, content: doc.content.map(swap) };
  };
  const note = (
    title: string,
    notebookId: string,
    ago: number,
    doc: NoteDoc,
    more: { tags?: string[]; pinned?: boolean; page?: object } = {},
  ) =>
    lib.createNote({
      title,
      notebookId,
      doc,
      tags: more.tags ?? [],
      page: more.page ?? {},
      createdAt: now - ago - 9 * DAY,
      updatedAt: now - ago,
      pinnedAt: more.pinned ? now - ago : null,
    }).id;
  const P = 'attachments/00000000-0000-4000-8000-000000000000.svg';

  const preamble = note('The Preamble', polity, 4 * 60_000, read(PREAMBLE), {
    tags: ['polity/constitution', 'revise'],
    pinned: true,
  });
  let paper = read(PRACTICE);
  paper = mark(paper, '42nd Constitutional Amendment', line('red'));
  paper = mark(paper, 'is justiciable', { type: 'strike' });
  paper = mark(paper, '(a) 1 only', ring());
  paper = mark(paper, 'Q1.', tick('green'));
  paper = mark(paper, 'not a part of the Constitution', { type: 'highlight', attrs: { color: 'yellow' } });
  paper = mark(paper, 'Money Bill', line('blue'));
  paper = mark(paper, 'fourteen days', ring('blue'));
  paper = mark(paper, '(b) the Lok Sabha', tick('green'));
  const practice = note('Practice set 4: Polity', polity, 2 * HOUR, paper, {
    tags: ['polity', 'practice'],
    pinned: true,
  });
  note('Fundamental Rights: Articles 12 to 35', polity, 5 * HOUR, read(RIGHTS), {
    tags: ['polity/constitution', 'revise'],
  });
  note(
    'Southwest monsoon',
    geography,
    26 * HOUR,
    read(MONSOON.replace('PICTURE', `![Two arms of the monsoon|78%](${P})`), [monsoon]),
    { tags: ['geography/climate'] },
  );
  note(
    'Nephron and urine formation',
    science,
    30 * HOUR,
    read(NEPHRON.replace('PICTURE', `![|70%](${P})`), [nephron]),
    { tags: ['science/biology'], pinned: true },
  );
  note('Repo rate, CRR and SLR', economy, 2 * DAY, read(RATES), { tags: ['economy/money', 'revise'] });
  note('Integrity and probity', ethics, 3 * DAY, read(ETHICS), { tags: ['ethics'] });
  note('संघ की कार्यपालिका', polity, 4 * DAY, read(HINDI), { tags: ['polity', 'हिंदी'] });
  note('Essay openings that work', society, 6 * DAY, read(ESSAY), { tags: ['essay'] });
  note(
    '',
    'inbox',
    7 * DAY,
    read('Ask in the library about the newspaper archive\n\n- timings\n- can I take photos of a page?'),
  );
  note('Rocks and minerals', geography, 9 * DAY, read(ROCKS), { tags: ['geography'] });
  lib.addTask('Revise the Fundamental Rights table', lib_day(now), null);
  lib.addTask('Practice set 5, timed', lib_day(now + DAY), null);
  lib.addTask('Redraw the monsoon map from memory');
  const done = lib.addTask('Read two editorials', lib_day(now));
  lib.tickTask(done.id, true);
  lib.saveSetting('scratchPad', 'Kesavananda Bharati: 24 April 1973, 13 judges, decided 7 to 6');
  return { preamble, practice, polity };
}
const lib_day = (at: number) => {
  const d = new Date(at);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};

const PREAMBLE = `
## Why it matters
- ==**Source of authority**==: the people of India, not a king and not the British Parliament
- ==**Nature of the State**==: Sovereign, Socialist, Secular, Democratic, Republic
- ==**Aims**==: Justice, Liberty, Equality, Fraternity
- ==**Date of adoption**==: 26 November 1949

> [!tip] Remember
> It was changed only once, by the 42nd Amendment (1976), which added =={green}Socialist, Secular and Integrity==.

## Is it a part of the Constitution?
| Case | Year | What the Supreme Court said |
| --- | --- | --- |
| Berubari Union | 1960 | Not a part of the Constitution |
| Kesavananda Bharati | 1973 | A part of it; can be amended, but not its **basic structure** |
| LIC of India | 1995 | An integral part of the Constitution |

## Words that are asked again and again
1. **Sovereign**: no outside power over India
2. **Republic**: the head of State is elected, not born to the post
3. **Fraternity**: the only word tied to the *dignity of the individual*

- [x] Learn the order of the five words
- [ ] Write the Preamble once without looking
`;
const PRACTICE = `
**Q1.** Consider the following statements about the Preamble:
1. It was amended by the 42nd Constitutional Amendment Act.
2. It is justiciable, that is, it can be enforced in a court.

Which of the statements given above is/are correct?
(a) 1 only
(b) 2 only
(c) Both 1 and 2
(d) Neither 1 nor 2

| Answer: (a) |
| --- |
| In the Berubari Union case (1960) the Court held that the Preamble was not a part of the Constitution. Kesavananda Bharati (1973) set this right. It is still not enforceable in a court. |

**Q2.** A Money Bill can be introduced only in:
(a) the Rajya Sabha
(b) the Lok Sabha
(c) either House
(d) a joint sitting

| Answer: (b) |
| --- |
| The Rajya Sabha must return a Money Bill within fourteen days. It may suggest changes, which the Lok Sabha is free to accept or reject. |

**Q3.** Which Article gives the right to constitutional remedies?
(a) Article 14
(b) Article 19
(c) Article 32
(d) Article 226
`;
const RIGHTS = `
| Right | Articles | Hook to remember |
| --- | --- | --- |
| Equality | 14 to 18 | Law, no discrimination, jobs, untouchability, titles |
| Freedom | 19 to 22 | Six freedoms, crimes, life, arrest |
| Against exploitation | 23 and 24 | Forced labour, child labour |
| Freedom of religion | 25 to 28 | Conscience, managing affairs, taxes, teaching |
| Culture and education | 29 and 30 | Minorities |
| Constitutional remedies | 32 | "Heart and soul" (Dr Ambedkar) |

- ==**Right to property**== left this list by the 44th Amendment (1978) and is now Article 300A
`;
const MONSOON = `
## Onset
- Reaches Kerala around ==1 June==
- Two arms: the ==**Arabian Sea arm**== and the ==**Bay of Bengal arm**==

PICTURE

## Withdrawal
- Begins from northwest Rajasthan in the second half of September
- The *retreating monsoon* brings rain to the Tamil Nadu coast
`;
const NEPHRON = `
The working unit of the kidney. Each kidney has about a million.

PICTURE

## Three steps
1. ==**Filtration**==: in the glomerulus, under pressure
2. ==**Reabsorption**==: glucose and most water go back, mainly in the proximal tubule
3. ==**Secretion**==: extra ions and wastes are added

Water balance: H^^{sub}2^^O is taken back in the collecting duct when =={blue}ADH== is present.
`;
const RATES = `
| Tool | What it is | When it goes up |
| --- | --- | --- |
| Repo rate | RBI lends to banks for a short time against securities | Loans cost more |
| CRR | Part of deposits kept with the RBI in cash; earns no interest | Banks can lend less |
| SLR | Part of deposits kept in cash, gold or approved securities | Banks can lend less |
`;
const ETHICS = `
> Integrity: doing the right thing when no one is watching.

- ==**Probity**==: tested and proven honesty in public life
- ==**Integrity**==: values and actions are one
- ==**Objectivity**==: deciding on merit and evidence

## Case-study frame
1. Who is affected?
2. What values are in conflict?
3. Options, with the cost of each
4. Decision, and how it will be explained
`;
const HINDI = `
## मुख्य बातें
- ==**अनुच्छेद 52**==: भारत का एक राष्ट्रपति होगा
- ==**अनुच्छेद 53**==: संघ की कार्यपालिका शक्ति राष्ट्रपति में निहित होगी
- ==**अनुच्छेद 74**==: राष्ट्रपति को सलाह देने के लिए मंत्रिपरिषद
`;
const ESSAY = `
- Start from one person's day, then widen to the country
- Start from a question the reader cannot answer at once
- Never start from a dictionary meaning
`;
const ROCKS = `
- ==**Igneous**==: cooled from magma or lava (granite, basalt)
- ==**Sedimentary**==: laid down in layers (sandstone, limestone)
- ==**Metamorphic**==: changed by heat and pressure (marble, slate)
`;
