/* npx tsx test/fixtures/many.mts <folder> [pictures] [KB]: 2,000 made-up notes, 300 of them with to-dos, for timing.
   With `pictures`, the first 1,000 notes also hold a picture each whose words were read. Each has a few bytes, or as
   many KB as are asked for. */
import path from 'node:path';
import type { DocNode } from '../../src/shared/doc/types';
import { Library } from '../../src/main/library/library';

const folder = process.argv[2];
if (!folder) throw new Error('Give the folder of a scratch profile');
const lib = new Library(path.join(folder, 'Library'));
/** How many of the notes hold a read picture. */
const PICTURES = process.argv[3] === 'pictures' ? 1000 : 0;
const SIZE = Number(process.argv[4] ?? 0) * 1024;
const slide =
  'Panchayati Raj पंचायती राज\nThree tiers तीन स्तर\nGram Sabha ग्राम सभा\nThe cartography of rivers मानचित्र\n';
const sentence = 'The council of ministers is collectively responsible to the House of the People. संविधान का भाग पाँच। ';
const p = (text: string): DocNode => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const item = (text: string, checked: boolean): DocNode => ({
  type: 'taskItem',
  attrs: { checked },
  content: [p(text)],
});
lib.tx(() => {
  for (let i = 0; i < 2000; i += 1) {
    // Most are short; one in forty is as long as the longest notes brought from the old app.
    const lines = i % 40 === 0 ? 290 : 4 + (i % 17);
    const content: DocNode[] = Array.from({ length: lines }, (_, j) => p(`${i}.${j} ${sentence.repeat(2)}`));
    if (i < 300)
      content.push({
        type: 'taskList',
        content: [item(`Revise part ${i}`, false), item(`Practise ${i}`, false), item(`Read ${i}`, true)],
      });
    if (i < PICTURES) {
      // Not a real picture: it is never looked at, only its words are searched.
      const { id } = lib.addFile(Uint8Array.from(Buffer.from(`made-up picture ${i}`.padEnd(SIZE, ` ${i * 7919}`))), {
        kind: 'picture',
        mime: 'image/png',
        words: `Slide ${i}\n${slide.repeat(4)}`,
      });
      content.push({ type: 'paragraph', content: [{ type: 'picture', attrs: { id } }] });
    }
    lib.createNote({
      title: `Note ${i}`,
      doc: { type: 'doc', content },
      updatedAt: 1_700_000_000_000 + ((i * 7919) % 2000),
    });
  }
});
lib.close();
