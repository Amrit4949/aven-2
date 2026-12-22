# Phase 11: the helper

**Goal.** The jobs the owner now does by copying into a chat, done beside the note. The helper proposes; the owner decides.

**Read.** `docs/old-aven.md` (`aven_gemini_config`), `docs/decisions.md` (13, 14), `src/app/note/SelectionBar.tsx`, `src/shared/legacy/markdown.ts` (`readBody`), Google's current documentation of the Gemini API.

**The owner gets.** Choose words, press "Ask": explain, shorten, make points, translate, correct, make questions with hidden answers. Ask about the whole note. Read a difficult slide.

*Without a key, or switched off, there is no trace of it in the app but its group in Settings.*

## Steps

1. **`src/main/secrets.ts`.** `keep(name, value)`, `take(name)`, `forget(name)`, with `safeStorage.encryptStringAsync` and `decryptStringAsync` (the plain ones are being given up; when `shouldReEncrypt` is set, keep it anew), written to `userData/secrets.json` as base64. Windows locks it to this person on this computer. The window can ask *whether* there is a key and give a new one; it never gets one back. Put the key pattern into a test that reads the logs, the library file, an export and the Drive folder and finds nothing.

2. **The old key.** "Use the key of the old Aven" in Settings: a reader that opens a copy of the old folder's `Local Storage` as in phase 02, takes `apiKey` and `model` from `aven_gemini_config`, and hands them straight to `keep`. The copy is removed at once. Never show, log or report it.

3. **`src/main/ai/gemini.ts`.** Only the main process speaks with Google, only to `generativelanguage.googleapis.com`, only after a press. The key goes in the header `x-goog-api-key`, never into an address.
   - The models come from the list the service gives (those that can `generateContent`); no name is fixed in the code. If the chosen one is gone, say so and offer the list.
   - Answers come in pieces (`streamGenerateContent?alt=sse`); each piece goes to the window as `News { about: 'ai', id, text }`. Stop works at once (`AbortController`). 60 s without a piece: stop.
   - Troubles in plain words: no internet; the key is not accepted; used up for now, with the time to wait if the answer names one; refused for its content; too long.
   - `AVEN_AI_URL` points tests to a small server on this computer; it counts only together with `AVEN_PROFILE`. No test ever speaks with Google.

4. **The box**, `src/app/note/HelperBox.tsx`, below the chosen words, 460 px wide, with one line at its foot: "Sent to Google: the 84 chosen words" (or "this whole note, 1,240 words", "this picture"). Jobs as buttons; a field "Ask something about this note"; the answer grows in it, drawn as it will look in the note. Then **Insert below**, **Replace** (only for shorten, correct, translate), **Copy**, **Again**, **Close**. Nothing goes into the note without a press, and one undo takes it out.
   Answers are asked for in Markdown and read with `readBody`, so they get Aven's own headings, lists, tables and highlights. Anything odd stays plain text.

5. **The jobs**, each a short instruction in `src/main/ai/jobs.ts`. All of them say: the reader prepares for the UPSC examination; keep to the text given; what is not in it must be marked as added; keep names, articles, years and numbers exactly; simple words; answer in the language of the text unless told otherwise.

   | Job | Asks for |
   | --- | --- |
   | Explain | Plain words, one example, how it is asked in Prelims and in Mains |
   | Shorten | A third of the length, no fact lost |
   | Make points | Bullets in the owner's own style: `- ==**Term**==: meaning` |
   | Translate | English to Hindi or back; keep technical terms in brackets |
   | Correct | Only spelling and grammar, wording stays |
   | Make questions | 5, 10 or 20, Prelims with four options, or Mains; as JSON by a schema, then made into hidden answers with the reason |
   | Read a picture | Words and tables of a slide, for what phase 09 could not read; may be kept as the picture's words |

6. **Settings, AI helper**: switch, key (put in, change, forget), model, language of answers, "Try it". One line on what Google may do with what is sent, taken from its current terms for free and for paid keys: read them when building this, and write what they say, not what you remember.

## Tests

Against the small server: pieces cut in the middle of a Hindi letter; each trouble; stop; a second question while the first runs; an answer with a table, with `<script>`, with a picture address (nothing is loaded). Insert, undo. Questions become hidden answers with no letter lost. `quiet.mjs`: with a key kept and nothing pressed, no address is asked for.

## Done when

- [ ] Each job was tried by the owner on real notes, and its instruction improved until they would use the answer.
- [ ] The key is nowhere but in `secrets.json`, locked.
- [ ] With no internet, the rest of Aven does not notice.

**Not now.** Questions over all notes together, answers that come by themselves, other providers (but keep `gemini.ts` the only file that knows Google).
