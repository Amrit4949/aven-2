/* npm run test:app: Aven killed or closed at any moment round Stop. The recording is in its note after the next start,
   once and whole. */
import { until } from './app.mjs';
import { p, startHelper, t } from './helperKit.mjs';
import { ask } from './library.mjs';
import { FAKE_SOUND, fileOf, partBytes, parts, press, record, recordingsIn, watchTracks } from './voiceKit.mjs';

const kit = await startHelper({ args: [FAKE_SOUND] });
const { check, wait, sql, profile } = kit;
let page;
const ready = async () => {
  page = kit.page;
  await watchTracks(page);
};
await ready();
const inside = (id) => recordingsIn(JSON.parse(kit.stored(id).doc)).map((n) => n.attrs.id);
const make = async (title) => {
  const id = await kit.note(title, [p(t('Alpha'))]);
  await kit.open(title);
  await kit.caret('Alpha');
  return id;
};

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const rounds = [];
/** The endings of what lies beside the library. */
const lying = () =>
  parts(profile)
    .map((name) => name.replace(/^[^.]*/, ''))
    .join(' ') || 'nothing';
const moments = [
  ...[0, 15, 30, 45, 60, 90, 160, 300].map((after) => [after, 'killed']),
  ...[0, 60, 90, 300].map((after) => [after, 'closed']),
];
for (const [after, how] of moments) {
  const title = `Gone ${after} ${how}`;
  const id = await make(title);
  await record(page);
  await wait(1600);
  const size = partBytes(profile);
  const pid = await kit.app.evaluate(() => process.pid);
  const gone = new Promise((done) => kit.app.process().once('exit', done));
  await press(page, 'Stop');
  await wait(after);
  if (how === 'killed') process.kill(pid, 'SIGKILL');
  else await kit.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()).catch(() => undefined);
  await gone;
  await until(() => !alive(pid), 10_000);
  const already = inside(id).length;
  const lay = lying();
  await kit.app.close().catch(() => undefined);
  await kit.again().catch(() => undefined);
  await ready();
  const there = await until(() => inside(id).length > 0 && parts(profile).length === 0, 15_000);
  const left = lying();
  await wait(300);
  const kept = inside(id);
  const sound = kept.length ? fileOf(profile, kept[0]) : null;
  rounds.push({ after, how, already, lay, times: kept.length, left, ok: there && kept.length === 1 && sound !== null && sound.bytes.length >= size * 0.9 }); // prettier-ignore
}
process.stdout.write(`     already in the note when it went, and what lay beside the library: ${rounds.map((r) => `${r.how} after ${r.after} ms ${r.already ? 'yes' : 'no'} (${r.lay})`).join(', ')}\n`); // prettier-ignore
check('killed or closed at any moment after Stop, the recording is in its note once, whole', rounds.every((r) => r.ok), JSON.stringify(rounds)); // prettier-ignore
check('no other note was made for one', sql("SELECT count(*) AS n FROM notes WHERE title = ''")[0].n === 0);
const notes = sql('SELECT id FROM notes').flatMap((n) => inside(n.id));
check(
  'every recording of every note has its file',
  notes.length === rounds.length && notes.every((id) => fileOf(profile, id)),
);

check('the library is sound', ask(profile, 'PRAGMA integrity_check')[0].integrity_check === 'ok');
await kit.end();
