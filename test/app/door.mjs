/* npm run test:app: the door on this computer (phase 13b, steps 4 and 5), on this project's own Aven and a scratch
   folder (see doorRun.mjs). Then the one thing only a test can make: an Aven that was removed. It runs by itself. */
import { writeFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import electronPath from 'electron';
import { clean, scratch, startApp } from './app.mjs';
import { connectApp } from './doorKit.mjs';
import { doorRun } from './doorRun.mjs';
import { start } from './pasteKit.mjs';

const kit = await start();
const own = scratch();
const env = { AVEN_PROFILE: kit.profile };
const { args } = await doorRun({ kit, startAgain: () => startApp(kit.profile), image: path.basename(electronPath), env, own }); // prettier-ignore

// A removed Aven: the program the small file names is gone.
const file = path.join(kit.profile, 'ai-door.json');
writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), program: path.join(own, 'gone', 'Aven 2.exe'), pipe: path.join(own, 'gone.sock') })); // prettier-ignore
const removed = await connectApp({ args, env });
const lost = await removed.call('list_tags');
kit.check('a removed Aven: it says Aven cannot be found', !lost.ok && /cannot be found/.test(lost.said), lost.said);
await removed.close();
clean(own);
await kit.end();
