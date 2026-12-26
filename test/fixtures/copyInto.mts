/* npx tsx test/fixtures/copyInto.mts <profile> <folder> [heavy] [library] [now]: switches the Drive copy on for a scratch profile, into
   a folder in scratch. Stands in for the switch in Settings. Prints nothing that is in the library. With `heavy` it
   first puts in 300 made-up notes, two of them with a file of 60 MB, which take a while to write. With `library` the
   safety copy of the day is made first, so that the copy of the whole library goes along. With `now` the copy is
   written here, and is there when this ends. */
import path from 'node:path';
import { Copy } from '../../src/main/drive/copy';
import { RealDisk } from '../../src/main/drive/disk';
import { makeFolder } from '../../src/main/drive/folder';
import { Library } from '../../src/main/library/library';

const [profile, parent, ...more] = process.argv.slice(2);
if (!profile || !parent) throw new Error('Give a scratch profile and a folder');
const lib = new Library(path.join(profile, 'Library'));
if (more.includes('heavy'))
  for (let i = 0; i < 300; i += 1) {
    const text = `${i} संविधान का भाग पाँच and the council of ministers`;
    const file = i % 150 === 75 ? lib.addFile(Buffer.alloc(60 << 20, `made up ${i} `), { kind: 'document', name: `${i}.bin`, mime: 'application/x' }).id : null; // prettier-ignore
    const more = file ? [{ type: 'attachment', attrs: { id: file, name: `${i}.bin` } }] : [];
    const content = [{ type: 'paragraph', content: [{ type: 'text', text }, ...more] }];
    lib.createNote({ title: `Note ${i % 100}`, doc: { type: 'doc', content } });
  }
if (more.includes('library')) await lib.backupNow();
const { how, root } = await makeFolder(lib, new RealDisk(), parent, { computer: 'test', sure: true });
if (how !== 'new' && how !== 'ours') throw new Error(how);
lib.saveSetting('drive', { on: true, folder: root });
if (more.includes('now')) {
  const failures: unknown[] = [];
  const done = await new Copy(lib, root, {
    disk: new RealDisk(),
    stopped: () => false,
    rest: () => Promise.resolve(),
    waits: [1000],
    now: Date.now,
    computer: 'test',
    begun: () => undefined,
    failed: (e) => failures.push(e),
  }).round();
  if (done.doing !== 'copied' || failures.length) throw new Error(`The copy was not written: ${done.doing}`);
}
lib.close();
