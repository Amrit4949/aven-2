# Phase 12: voice

**Goal.** Record in a note, and never lose a recording, whatever happens to the computer.

**Read.** `recording` in `src/editor/schema/nodes.ts`, `addFile`, the permission handler in `src/main/main.ts`.

**The owner gets.** Insert, Recording. A strip with time and level while it runs, and a small player in the note after it. Old recordings play too.

## Steps

1. **Asking for the microphone.** The permission handler today always says yes to `media`. Change it: yes only between `'voice.begin'` and `'voice.end'`, and only when `details.mediaTypes` is `['audio']`. Never a camera, never the screen. If Windows says no, show where to allow it: Windows Settings, Privacy, Microphone.

2. **Recording.** `MediaRecorder`, `audio/webm;codecs=opus`, 32,000 bits a second (about 14 MB an hour), `start(1000)`. Each second's piece goes to main with `'voice.add'(id, bytes)`, which appends it to `userData/Recording/<id>.webm`. So a crash loses a second. Beside it `<id>.json`: note, start, name.
   Tried here: a file cut off in the middle still plays.

3. **The strip** at the foot of the note: red dot, time, level, Pause, Stop, and "Throw away" which asks. It stays when another note is opened, and names the note it belongs to. Closing the window stops the recording and keeps it. The computer must not fall asleep meanwhile (`powerSaveBlocker`).

4. **Stop**: `addFile(bytes, { kind: 'audio', mime: 'audio/webm', seconds })`, and a `recording` in the note where the caret was when it began: "Recording, 22 Dec, 14:05". If the note is no longer open, it is put at its end through the library. Then the part files go.

5. **At the start**, part files left over: "A recording of 21 December was not finished. It is kept in the note …". Done like step 4.

6. **The player**, a node view: play, line to jump, time, 1×, 1.25×, 1.5×, 2×, ⋯ with Rename, Save as, Delete. Such a file does not know its length: `duration` is `Infinity` until `currentTime` was set to `1e10` once. Do that before showing the line, or show `files.seconds`. One plays at a time.

## Tests

App tests with Chromium's own sound (`--use-fake-device-for-media-stream`): record 3 s, stop, play, jump. Kill the app while recording: the recording is there after the start. No microphone. Two notes. `'media'` asked for without a press: refused.

## Done when

- [ ] An hour's recording can be stopped, kept and jumped in without the window halting.
- [ ] The microphone sign of Windows shows only while recording.

**Not now.** Turning speech into words, sound from the computer itself, marks in time.
