/* npx tsx test/fixtures/many.mts <folder>: 2,000 made-up notes, 300 of them with to-dos, for timing. */
import path from 'node:path';
import type { DocNode } from '../../src/shared/doc/types';
import { Library } from '../../src/main/library/library';

const folder = process.argv[2];
if (!folder) throw new Error('Give the folder of a scratch profile');
const lib = new Library(path.join(folder, 'Library'));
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
    lib.createNote({
      title: `Note ${i}`,
      doc: { type: 'doc', content },
      updatedAt: 1_700_000_000_000 + ((i * 7919) % 2000),
    });
  }
});
lib.close();
