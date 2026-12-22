/* npx tsx test/fixtures/fill.mts <folder>: puts the made-up study notes into a scratch profile. */
import path from 'node:path';
import { Library } from '../../src/main/library/library';
import { fill } from './study';

const folder = process.argv[2];
if (!folder) throw new Error('Give the folder of a scratch profile');
const lib = new Library(path.join(folder, 'Library'));
process.stdout.write(JSON.stringify(fill(lib)));
lib.close();
