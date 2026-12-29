/* Makes a stand-in for the old Aven's folder (%APPDATA%\Aven), with one made-up record of every kind.
     npx electron reference/make-old-profile.cjs <folder> [number of extra notes] [file for the records]
     The records are also written as JSON into that file, so that a test can compare. With `hold` in
     place of a number, an existing folder is opened and held, as the old app does while it runs. With `write`
     and a file of records ({ store: [record] }), they are put into a folder that is there, as when the old app
     is written in once more.
     With `empty`, the library is made and nothing is put into it. With `again`, a folder that is there is opened
     once more and much is written to its storage, so that what it held is sorted into a table, as in an app that
     was used for long.
   The shapes are the old app's own; the words are invented. Tests use it. Never point it at a real folder. */
const { app, BrowserWindow, protocol } = require('electron');
const { readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const args = process.argv.slice(process.argv.findIndex((a) => a.endsWith('make-old-profile.cjs')) + 1);
app.setPath('userData', path.resolve(args[0]));
// Chromium would fetch a spelling list, and a test has no business on the internet.
app.on('session-created', (made) => {
  made.setSpellCheckerLanguages([]);
  made.setSpellCheckerEnabled(false);
});
// The one recording of the stand-in is made while this runs, from Chromium's own made-up sound, never a microphone.
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

/** Runs inside the page. */
async function fill(extra, key) {
  const db = await new Promise((done, fail) => {
    const q = indexedDB.open('aven', 2);
    q.onupgradeneeded = () => {
      for (const s of ['notes', 'notebooks', 'tasks', 'attachments']) q.result.createObjectStore(s, { keyPath: 'id' });
      q.result.createObjectStore('meta', { keyPath: 'key' });
    };
    q.onsuccess = () => done(q.result);
    q.onerror = () => fail(q.error);
  });
  if (extra === null) {
    db.close();
    return { notes: [] };
  }
  const put = (store, value) =>
    new Promise((done, fail) => {
      const t = db.transaction(store, 'readwrite');
      t.objectStore(store).put(value);
      t.oncomplete = done;
      t.onerror = () => fail(t.error);
    });
  // Recorded as the old app recorded: what MediaRecorder gives, kept as audio/webm, with its length in seconds.
  const recording = async (seconds) => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream);
    const pieces = [];
    recorder.ondataavailable = (e) => pieces.push(e.data);
    const over = new Promise((done) => (recorder.onstop = done));
    recorder.start();
    await new Promise((done) => setTimeout(done, seconds * 1000));
    recorder.stop();
    await over;
    stream.getTracks().forEach((track) => track.stop());
    return new Blob(pieces, { type: 'audio/webm' });
  };
  const sound = await recording(3);
  const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const day = 86_400_000;
  const start = Date.UTC(2026, 9, 1);
  const picture = async (colour) => {
    const c = new OffscreenCanvas(320, 180);
    const g = c.getContext('2d');
    g.fillStyle = colour;
    g.fillRect(0, 0, 320, 180);
    return c.convertToBlob({ type: 'image/png' });
  };
  const note = (n, more) => ({
    id: id(n),
    title: '',
    body: '',
    boxes: [],
    notebookId: 'nb-inbox',
    tags: [],
    kind: 'note',
    captureMeta: null,
    pinned: false,
    deleted: false,
    createdAt: start + n * day,
    updatedAt: start + n * day + 5000,
    ...more,
  });
  // Hindi that no packing makes short: every word is another one.
  const long = () => {
    let n = 7;
    const sign = () => String.fromCharCode(0x915 + (((n = (n * 1103515245 + 12345) % 2147483648) >> 16) % 36));
    return Array.from({ length: 15_000 }, () => `${sign()}ा${sign()}ि${sign()}${sign()}`).join(' ');
  };
  const notes = [
    note(1, {
      title: 'Parliament',
      notebookId: 'nb-polity',
      tags: ['#polity/parliament', '#revise'],
      pinned: true,
      body: `# Two Houses\n\n- ==**Lok Sabha**==: the House of the People\n- =={green}**Rajya Sabha**==: the Council of States\n\n![The two Houses|45%](attachments/${id(101)}.png)\n\nSee [[Money Bill]] and [[Money Bill#Who decides|the Speaker]].`,
      comments: [
        {
          id: 'c1',
          quote: 'Council of States',
          text: 'One third retire every two years',
          author: 'You',
          createdAt: start,
        },
      ],
      pageSize: 'wide',
      pageStyle: 'ruled',
      fontStyle: 'serif',
    }),
    note(2, {
      title: 'Money Bill',
      notebookId: 'nb-polity',
      tags: ['#polity/parliament'],
      body: '## Who decides\n\nThe Speaker. H^^{sub}2^^O and x^^2^^ stay as they are.\n\n> [!tip] Remember\n> Only in the Lok Sabha.\n\n| Bill | Where |\n|---|:-:|\n| Money | Lok Sabha |\n| Ordinary | Either |',
      boxes: [{ id: 'b1', title: 'Side', body: 'A note at the side.', x: 780, y: 120, width: 260 }],
      recordings: [{ id: id(103), mime: 'audio/webm', duration: 3, size: sound.size, createdAt: start, name: 'Class' }],
      textSize: 18,
    }),
    note(3, { title: 'राज्य सभा', notebookId: 'nb-polity', body: '- [ ] अनुच्छेद 80 पढ़ना है\n- [x] अनुच्छेद 79' }),
    note(4, {
      body: `Slide from class\n\n![|180px](attachments/${id(102)}.png)\n\n![lost](attachments/${id(199)}.png)`,
    }),
    note(5, {
      title: 'Monsoon explained',
      kind: 'clip',
      captureMeta: { url: 'https://example.org/monsoon', from: 'clip' },
      body: 'Text from a page.\n\n[![chart\\](https://example.org/a.png)](https://example.org)',
    }),
    note(6, { title: 'Thrown away', deleted: true, body: 'Still here, in the trash.' }),
    note(7, {}),
    note(8, { title: 'Money Bill', body: 'A second note with the same name, in the Inbox.' }),
    { ...note(9, { title: 'Sample', body: 'From the first start of the old app.' }), id: 'n-welcome' },
  ];
  for (const n of notes) await put('notes', n);
  for (let i = 0; i < extra; i += 1)
    await put(
      'notes',
      note(1000 + i, {
        title: `Extra ${i}`,
        // The last one is longer than Chromium keeps inside its database: it goes into a file of its own.
        body: `- ==**Term ${i}**==: ${i === extra - 1 ? long() : 'words '.repeat(i % 200)}`,
        // An hour apart: a day each would reach years into the future, before every note written today.
        createdAt: start + i * 3_600_000,
        updatedAt: start + i * 3_600_000 + 5000,
      }),
    );

  await put('notebooks', { id: 'nb-inbox', name: 'Inbox', createdAt: start });
  await put('notebooks', { id: 'nb-polity', name: 'Polity', createdAt: start });
  await put('notebooks', { id: 'nb-ethics', name: 'Ethics', createdAt: start });
  await put('tasks', {
    id: 't1',
    text: 'Revise Polity',
    done: false,
    noteId: id(1),
    createdAt: start,
    doneAt: null,
    dueDate: '2026-12-24',
  });
  await put('tasks', {
    id: 't-draft',
    text: 'Sample task',
    done: true,
    noteId: null,
    createdAt: start,
    doneAt: start,
    dueDate: null,
  });
  const meta = {
    seeded: true,
    scratchpads: [
      { id: 's1', title: 'Today', text: 'Buy a pen' },
      { id: 's2', title: 'Ideas', text: 'Essay on water' },
    ],
    savedSearches: ['tag:polity updated:week', '"money bill"'],
    notebookOrder: ['nb-polity', 'nb-ethics', 'nb-inbox'],
    homeLayout: ['quick', 'recent'],
    spaces: { v: 1, items: [{ id: 'sp1', name: 'Prelims', notebookIds: ['nb-polity'], pinnedNoteIds: [id(3)] }] },
  };
  for (const [key, value] of Object.entries(meta)) await put('meta', { key, value });

  const a = await picture('#c4defc');
  const b = await picture('#bdebc4');
  const files = [
    { id: id(101), mime: 'image/png', width: 320, height: 180, size: a.size, bytes: a, ocr: 'Lok Sabha Rajya Sabha' },
    { id: id(102), mime: 'image/png', width: 320, height: 180, size: b.size, bytes: b },
    {
      id: id(103),
      kind: 'audio',
      mime: 'audio/webm',
      duration: 3,
      size: sound.size,
      name: 'Class',
      createdAt: start,
      bytes: sound,
    },
    {
      id: id(104),
      kind: 'document',
      mime: 'application/pdf',
      name: 'Syllabus.pdf',
      size: 5000,
      createdAt: start,
      bytes: new Blob([new Uint8Array(5000).fill(37)], { type: 'application/pdf' }),
    },
    {
      id: id(105),
      kind: 'drawing',
      width: 760,
      height: 300,
      strokes: [{ tool: 'pen', colour: 'blue', size: 2, pts: 'ngjGLWTOCgsA' }],
      points: 2,
      createdAt: start,
      updatedAt: start,
    },
    {
      id: `ink:${id(1)}`,
      kind: 'pageInk',
      noteId: id(1),
      version: 1,
      width: 760,
      height: 1000,
      strokes: [{ tool: 'pen', colour: 'red', size: 2, pts: 'ngjGLWTOCgsA' }],
      points: 2,
      updatedAt: start + 6 * day,
    },
    {
      id: `rev:${id(1)}`,
      kind: 'revisions',
      noteId: id(1),
      list: [{ id: 'r1', at: start + 2 * day, title: 'Parliament', body: '# Two Houses' }],
    },
  ];
  for (const f of files) await put('attachments', f);
  localStorage.setItem('aven.theme', 'paper');
  localStorage.setItem('aven.note.zoom', '110');
  localStorage.setItem('aven_gemini_config', JSON.stringify({ apiKey: key, model: 'made-up-model' }));
  // Everything as it stands in the database, without the bytes.
  const all = {};
  for (const store of ['notes', 'notebooks', 'tasks', 'meta', 'attachments'])
    all[store] = await new Promise((done, fail) => {
      const q = db.transaction(store).objectStore(store).getAll();
      q.onsuccess = () => done(q.result.map((r) => ({ ...r, bytes: undefined })));
      q.onerror = () => fail(q.error);
    });
  db.close();
  return all;
}

/** Runs inside the page: puts these records into the database that is there. */
async function put(records) {
  const db = await new Promise((done, fail) => {
    const q = indexedDB.open('aven');
    q.onsuccess = () => done(q.result);
    q.onerror = () => fail(q.error);
  });
  for (const [store, list] of Object.entries(records))
    await new Promise((done, fail) => {
      const t = db.transaction(store, 'readwrite');
      for (const value of list) t.objectStore(store).put(value);
      t.oncomplete = done;
      t.onerror = () => fail(t.error);
    });
  db.close();
}

/** Runs inside the page: opens the database and does not let go of it. */
async function hold() {
  globalThis.held = await new Promise((done, fail) => {
    const q = indexedDB.open('aven');
    q.onsuccess = () => done(q.result);
    q.onerror = () => fail(q.error);
  });
}

const holding = args[1] === 'hold';
if (holding) app.requestSingleInstanceLock(); // as the old app did: it makes the file `lockfile`
void app.whenReady().then(async () => {
  const page = { headers: { 'content-type': 'text/html' } };
  protocol.handle('app', () => new Response('<!doctype html><title>old</title>', page));
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
  await win.loadURL('app://aven/index.html');
  if (holding) {
    await win.webContents.executeJavaScript(`(${hold})()`);
    process.stdout.write('held\n');
    return;
  }
  if (args[1] === 'write') {
    const records = readFileSync(path.resolve(args[2]), 'utf8');
    await win.webContents.executeJavaScript(`(${put})(${records})`);
    process.stdout.write('written\n');
    win.destroy();
    setTimeout(() => app.quit(), 800);
    return;
  }
  if (args[1] === 'again') {
    // More than the 4 MB that LevelDB holds in memory: when it opens a log that long, it writes a table. So the
    // start after this one surely has a table. It is on the disk before this one ends.
    await win.webContents.executeJavaScript(
      "for (let i = 0; i < 5; i += 1) localStorage.setItem('filler' + i, String(i).repeat(1000000))",
    );
    win.webContents.session.flushStorageData();
    setTimeout(() => app.quit(), 1500);
    return;
  }
  const all = await win.webContents.executeJavaScript(
    // A test of the helper makes its own key at each run: nothing in this project may look like one.
    `(${fill})(${args[1] === 'empty' ? null : Number(args[1] ?? 0)}, ${JSON.stringify(process.env.AVEN_OLD_KEY ?? 'made-up-key')})`,
  );
  if (args[2]) writeFileSync(path.resolve(args[2]), JSON.stringify(all));
  process.stdout.write(`${all.notes.length} notes, written by Chromium ${process.versions.chrome}\n`);
  win.destroy();
  setTimeout(() => app.quit(), 800); // time for the database to reach the disk
});
