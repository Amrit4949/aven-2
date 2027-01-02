/* Runs the parts of the app test side by side, each on a scratch library of its own, and no more at a
   time than the machine can carry. */
import { fork, spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { clean, scratch, startApp } from './app.mjs';

/* On a machine that has never run Aven the first start reads all of it from the disk. On GitHub's Linux
   machine that has taken more than five seconds, for every part that was starting then. So one start is
   made alone and its time is written down; each part after it still has five seconds, and besides only the time for which
   `plainDisk` saw the disk itself stand still. */
const profile = scratch();
const began = Date.now();
const { app } = await startApp(profile, { patience: 30_000 });
process.stdout.write(`the first start on this machine took ${((Date.now() - began) / 1000).toFixed(1)} s\n`);
await app.close();
clean(profile);

// The longest first, so that the short ones fill the gaps.
const parts = [
  'closeFirst',
  'oldStop',
  'old',
  'again',
  'voiceGone',
  'safety',
  'voiceTrouble',
  'writing',
  'run',
  'keys',
  'quiet',
  'about',
];
let bad = 0;
const clock = () => new Date().toISOString().slice(11, 19);
const notes = scratch();
process.env.AVEN_DISK_LOG = path.join(notes, 'disk.txt');
const disk = fork('test/app/plainDisk.mjs');
const runPart = (part) =>
  new Promise((done) => {
    const child = spawn(process.execPath, [`test/app/${part}.mjs`], { env: process.env });
    const began = clock();
    let out = '';
    for (const s of [child.stdout, child.stderr])
      s.on('data', (d) => {
        out += d;
      });
    child.on('exit', (code) => {
      process.stdout.write(`\n${part}, ${began} to ${clock()}\n${out}`);
      if (code !== 0) bad += 1;
      done();
    });
  });
/* This one rests the pointer on a toast for more than six seconds. All parts share one screen, and whenever
   another window opens or goes, the system tells the window below where the real mouse stands: the toast
   then sees the pointer leave, and is right to go. So it runs while nothing else does. */
await runPart('trash');
/* These drag, hover and open menus with a pointer that only the browser knows. The real mouse lies still somewhere on
   the same screen, and a window that opens beside them makes the system say where: "here, and no button is down".
   A made-up drag that has just begun is let go then, and a tip goes. One move of the real mouse does the same with no
   other window at all. A real mouse says that its button is down: `hand` drags with one while another window opens,
   takes the focus and goes. */
await runPart('places');
await runPart('lists');
await runPart('several');
await runPart('hand');
/* Presses the keys of the machine: whatever window has the focus hears them. */
await runPart('keyboard');
/* When another window takes the focus, the browser ends the word that is being composed, in any field of any
   page, and the signs sent after it begin a new one. So nothing else may open a window meanwhile. */
await runPart('hindi');
await runPart('hindiWords');
/* Records from Chromium's made-up sound, with Hindi composed while it stops, and Aven is closed and killed meanwhile:
   by itself. Then recordings that travel, and an hour's recording, with the window timed. */
await runPart('voice');
await runPart('voiceCopy');
await runPart('voiceHour');
/* The helper, against a small server here: Hindi composed while an answer grows, so by itself. Then where its key
   goes and does not go, and the key of the old Aven. */
await runPart('helper');
await runPart('helperRun');
await runPart('helperKey');
// Makes a second person on the computer, so only on GitHub's Windows, never on somebody's own.
if (process.platform === 'win32' && process.env.GITHUB_ACTIONS === 'true') await runPart('helperLock');
/* Home and the Tasks page: Hindi composed, rows dragged, and the page timed with 2,000 notes. */
await runPart('tasks');
/* The note kept while Home or Tasks is shown, with a slow library, and the clipboard. It times letters too. */
await runPart('kept');
/* Times the Tasks page: by itself. */
await runPart('tasksSpeed');
/* The search box, the found words and the saved searches, with Hindi composed; then the time they take. */
await runPart('search');
await runPart('searchSpeed');
/* Times a letter typed in the find bar. Beside two other parts, on a machine with two processors, it measured them
   as much as Aven. */
await runPart('find');
/* Copies a link and pastes it: the clipboard is one for the whole machine. */
await runPart('links');
/* Presses web addresses in every kind of place, with the browser stood in for; copies one. */
await runPart('webLinks');
/* A link to each heading: copied, pasted and pressed, and the note brought to it. It uses the clipboard. */
await runPart('headingLinks');
/* What becomes of such a link when its heading is typed in, split, cut, copied, dragged. The clipboard. */
await runPart('headingCases');
/* The contents list: inserted, pressed, copied, printed and drawn over, and typing timed with it. The clipboard. */
await runPart('contents');
/* Pastes from the clipboard, and times a large picture. */
await runPart('paste');
/* Copies every look between notes, out to the clipboard and in from the old Aven. */
await runPart('pasteLooks');
/* Colours one cell and chosen cells: drags with the pointer. */
await runPart('cells');
/* A table wider than the page: its menu, the wheel, drags, the clipboard, paper and typing timed in a long note. */
await runPart('wideTables');
/* Pen marks in such a table, pictured and drawn over. */
await runPart('wideTablesPen');
/* Videos: taken in, played, served in parts, full screen, the keys, paper. The clipboard, so by itself. */
await runPart('videos');
/* Every menu on something in a note, each line pressed and taken back. It takes the keys away, so by itself. */
await runPart('menus');
/* Letter spacing: Hindi measured and pictured, paper, new notes, and typing timed in a long note. */
await runPart('spacing');
/* Notes of before are pictured as before, whatever new notes are asked to look like. */
await runPart('oldLooks');
/* Opens, prints, exports and copies notes of every kind, and holds each row against what it was. */
await runPart('looking');
/* The clipboard, and Hindi composed while pictures come in. */
await runPart('pasteWords');
/* Presses every tool that went into More, at two widths. */
await runPart('moreTools');
/* Reads the words in made-up slides with the real reader, and pastes one from the clipboard. */
await runPart('slides');
/* Counts the numbers and words read rightly on twenty more. */
await runPart('numerals');
/* Times each letter typed while 50 slides are read. */
await runPart('readSpeed');
/* Writes 2,000 notes and 1,000 pictures into a folder and times each letter typed meanwhile. */
await runPart('driveSpeed');
/* Switches the Drive copy on and off in Settings, with folders that come and go. */
await runPart('drive');
/* Brings a copy back at the first start of a new Aven, and into one that is in use. */
await runPart('driveBack');
/* Times each letter typed while 2,000 notes and 1,000 pictures are brought back. */
await runPart('driveBackSpeed');
/* Kills Aven while it writes a large file. */
await runPart('driveKill');
/* Times how long a slow web picture is waited for. */
await runPart('webPictures');
/* Prints through the dialog, with the hidden print page and the dialogs of the system stood in for; then a notebook
   of 300 notes, with the window and the main process timed. */
await runPart('print');
await runPart('printMany');
/* Exports from a note, a notebook and Settings, and brings "Everything" back into a new Aven. */
await runPart('export');
/* Files coming in, with the system's dialog stood in for and a file dropped onto the list; there and back as
   Markdown; and a large file, with the window and the main process timed. */
await runPart('filesIn');
await runPart('filesTrouble');
await runPart('webPage');
await runPart('openedWith');
await runPart('filesBack');
await runPart('filesBig');
/* Uses the clipboard, drags and zooms with the pointer, and starts Aven again. */
await runPart('figures');
await runPart('keptFiles');
/* Files that take their time to come, while one types, chooses and goes elsewhere. */
await runPart('insertSlow');
/* Chooses words and presses keys in notes it makes, and closes Aven while a comment is typed. */
await runPart('comments');
/* AI apps: changes to the open note while words and Hindi are typed into it, so by itself; and 200 notes made. */
await runPart('agent');
/* The door AI apps on this computer come through, with the bundled server. It finds the Aven that the server starts
   among all that run, so it runs by itself. */
await runPart('door');
/* The online door, with a stand-in for Tailscale's command: its page in a window of its own, the window closed while
   online, and Aven started again as Windows would start it. By itself: it starts and ends Aven and times it. */
await runPart('online');
await runPart('onlineClosed');
/* Presses the arrows of hidden answers and headings, and starts Aven again. */
await runPart('answers');
/* Measures how long the window stands still while a save waits. Beside two parts that bring in old notes it measured
   the disk of GitHub's Windows machine too. */
await runPart('held');
/* Lays out and draws hundreds of pages. Beside it, on a machine with two processors, `held` once waited more than
   its five seconds for the window. */
await runPart('old-ink');
/* Real pointer events of mouse, pen and touch, the clipboard, and drags: by themselves. */
await runPart('pen');
await runPart('drawing');
await runPart('oldDrawings');
/* Measures the frames that show a line being drawn. */
await runPart('penFrames');
// Only on a computer that has real notes: they print numbers and nothing else.
if (process.env.REAL_NOTES)
  for (const part of [
    'realInk',
    'realAnswers',
    'realPaste',
    'realTasks',
    'realSearch',
    'realPictures',
    'realDrive',
    'realHelper',
    'realVoice',
    'realPrint',
    'realImport',
    'realAgent',
    'realFacts',
    'realHeadings',
    'realTables',
  ])
    // prettier-ignore
    await runPart(part);
const lane = async () => {
  for (let part = parts.shift(); part; part = parts.shift()) await runPart(part);
};
await Promise.all(Array.from({ length: availableParallelism() + 1 }, lane));
await new Promise((done) => {
  disk.once('exit', done);
  disk.send('end');
});
clean(notes);
process.exit(bad ? 1 : 0);
