# Phase 13b: AI apps

**Goal.** The AI apps the owner talks to, Claude and Gemini above all, can find, read, make, change and delete notes in Aven, as the owner could, and nothing is ever lost by it.

**The owner asked** (27 December 2026): "It should have full function." "Any can make notes, can highlight, can add images, can also comment, can also bold, italic, underline. Once an AI app can control the app inside." "Both Gemini and Claude chat app." "We will build online too, so that Gemini could access also." All notes.

**Read.** `docs/decisions.md` (17, and the changed 14), `docs/demand.md` (E6, E7), `src/shared/api.ts` and `src/main/doors.ts` (the doors and their checks), `src/main/library/notes.ts` (`saveNote` with `baseRev`, the versions), `src/main/library/comments.ts`, `src/shared/markdown/write.ts`, `src/shared/import/markdown.ts`, step 5 of phase 13 (the rules of fetching), `src/main/secrets.ts`. The protocol and its tools as npm gives them, since GitHub does not open other projects to these sessions: the toolkit `@modelcontextprotocol/sdk` 1.32.3, which speaks the protocol of 2025-11-25 (its README, its types, its parts for signing in under `server/auth`), and the packer of Claude's extension files `@anthropic-ai/mcpb` 2.1.2 (its README and `schemas/`). Write in the entry what you followed.

**The owner gets.** In Settings, "AI apps", off until switched on. Claude's desktop app gets Aven by one press. Online, the Gemini app and Claude on the web and the phone reach Aven through an address of the owner's own, while the laptop is on. Every change an app makes can be undone, and Aven lists them.

*Three sessions: steps 1 to 3, then 4 and 5, then 6 to 8. A review after the second session, and one after the third that tries to break the sign-in before anything else.*

## Steps

1. **The actions** (`src/main/agent/`): one list, each with checked inputs, plain English words for the app (what it does, an example, what it may not do), and a limit on what it gives back. They run in the main process through the library's own calls, never with SQL of their own, and none holds the main process for more than 50 ms.

   | Read | Change |
   | --- | --- |
   | `search_notes`: the search of phase 09 (words in English and Hindi, a notebook, a tag, days), with a few words around each find | `make_note`: title, Markdown, notebook, tags. `make_notebook` |
   | `read_note`: the facts (title, notebook, tags, days, pinned, `rev`, links to and from), then the top blocks, each with its `bid` and its Markdown; its comments, tasks and pictures. At most 40,000 letters a time; `from` gives the rest | `edit_note`: blocks written anew, put before or after a block, or taken out, by `bid`, with Markdown; against the `rev` that was read; at most 50 blocks a call |
   | `look_at_picture`: a picture of a note, at most 1600 px | `replace_words`: words quoted from one block, in place, the marks around them kept |
   | `list_notebooks`, `list_tags`, `recent_notes`, `due_tasks` | `format_text` on words quoted from one block (`nth` where they stand more than once): bold, italic, underline, struck, highlight in its colours, small letters above and below, code, a link |
   | `note_history`: the versions of a note | `add_comment` on words quoted from one block; `comment_done` |
   | | `add_picture` (below), `add_task` (with a day), `tick_task` |
   | | `rename_note`, `move_note`, `tag_note`, `untag_note`, `pin_note` |
   | | `delete_note` (into the trash), `restore_note` |
   | | `undo_change`: one entry of "What AI apps did" |
   | | `show_note`: opens it in Aven's window |

   - **Markdown both ways,** with the writer of phase 10 and the reader of phase 13. Underline, highlight with its colour, and small letters stand as `<u>`, `<mark>`, `<sub>` and `<sup>`, which the reader must then know. What must survive a block written anew stands as a small tag the reader turns back: the words of a comment (`<span data-comment>`), a link to a note.
   - **A block Markdown cannot hold whole** (a drawing, pen marks, a recording) is shown for what it is. It can be moved or taken out, never written over. A recording is given by its name and length only, never its sound.
   - **`add_picture`:** from a web address, by the rules of phase 13's step 5; from bytes the app sends; or from a file in the owner's Pictures, Downloads, Desktop or Documents. Picture kinds only, 20 MB at most.
   - **Out of reach:** the settings, the helper's key, the safety copies, the Drive folder, any file outside the library. No export, no print, nothing deleted for good.
   - **Reading changes no row of the library.**

2. **Nothing is lost.**
   - Before each change, the note as it was goes into its History, with the reason "before Claude changed it" (the name the app gives).
   - Every change is one entry of "What AI apps did": when, which app, which note, what. Its "Undo" brings back the note as it was. If the note changed since, Aven says so, and what is there goes into History first.
   - **A note open in the window:** what the owner typed is saved first (`flush`). The change then waits until the owner has not typed in that note for two seconds; after 20 s it is refused with "The owner is writing in this note; try again later". The window shows the change as one step, which `Ctrl+Z` takes back.
   - A change against an old `rev` is refused with "Read the note again".
   - **A brake:** an app that puts more than 20 notes into the trash, or changes more than 100, within an hour is stopped until the owner lets it go on in Aven.
   - A comment by an app begins with its name: "Claude: …". The Drive copy takes these changes like any other.

3. **Settings, "AI apps."**
   - On or off (off at first): the door on this computer, and the online door, each by itself.
   - Each app that has come, with its last visit: on this computer by the name it gives, online by its sign-in. An online app has "Only read" and "Disconnect".
   - "What AI apps did".
   - Plain words: "What an app reads goes to its company: Google for Gemini, Anthropic for Claude." When it is off, every door answers "AI apps are off in Aven's Settings".

4. **The door on this computer.** A small server of the protocol over stdio, made with `@modelcontextprotocol/sdk` 1.32.3 (exact, MIT), bundled by itself. It does nothing alone: it passes each call to Aven through a named pipe (a Unix socket in tests), with a secret of 32 bytes from a file in Aven's data folder; a call without it is refused. If Aven is not running when a tool is called, it starts Aven and waits for it. `readOnlyHint` and `destructiveHint` as they are.
   - **Claude's desktop app:** "Add to Claude's desktop app" copies the extension file into Downloads and opens it; Claude's app asks the owner and installs it. Aven never writes into another program's settings.
   - **The extension file** is a `.mcpb` with manifest version 0.2, as the packer writes it by default (its newest, 0.4, may not be taken by every Claude app yet). It is made when the installer is made, with the packer `@anthropic-ai/mcpb` 2.1.2 (exact, MIT), which is used at build time and in tests only, never in the installed app. The server finds Aven's program, the pipe and the secret through a small file that Aven writes into its data folder at each start. It tells Aven its version; an older one is asked to be added again from Settings.
   - **Other apps that run a server on this computer** (Gemini CLI and others): Settings shows the lines to add.

5. **Tried on Windows:**
   - the extension file: its manifest checked by the packer's own `validateManifest`, then unpacked and its server started as the manifest says;
   - a client of the toolkit speaking to the server, against an installed Aven with made-up notes, through every action;
   - Aven closed, then started by the server;
   - a pipe without the secret, refused.

6. **The online door.** The same actions over the protocol's Streamable HTTP, on `127.0.0.1` only, on a port of its own, chosen once and kept.
   - **Signing in:** Aven is its own OAuth 2.1 server, as the specification says: the metadata; a client registers itself in both ways the protocol names, by the address of its own description (fetched by the rules of phase 13's step 5) or by a request (dynamic registration); PKCE with S256 only; tokens for this server only (`resource`). Use the toolkit's own parts for it where they fit.
   - **The page that lets an app in** names the app and where it sends the owner back. It asks for a code of six figures that Aven's window shows for two minutes, so only someone at the laptop can let an app in. No frame, no script from elsewhere, a form that can be sent only once.
   - **Tokens:** good for an hour, renewed by one that changes each time and is good for 30 days. They are kept only as hashes, outside the library: never in the Drive copy or a log (nor, later, in "Copy facts for help" of phase 14). "Disconnect" ends them at once.
   - **Every request:** the token; the `Host` it should have (the owner's address); at most 1 MB; at most 60 a minute for an app. Nothing else is answered. A web page in the owner's browser can reach none of it.
   - An app that cannot register itself: Settings makes a Client ID and secret for that one app, to paste into it (Gemini asks for them under "Additional settings"). Left empty, the app registers itself.
   - Each visit goes into "What AI apps did", with the app's name.

7. **The address,** through Tailscale Funnel. It is free, and the lock opens on the laptop, so Tailscale cannot read what passes.
   - When Tailscale is installed and signed in, "Go online" in Settings runs `tailscale funnel` for Aven's port and shows the address (`https://….ts.net/mcp`) to paste into the app: in Gemini, Connectors, "+ Custom", "Connect to an MCP server" (seen on the owner's account, 27 December 2026); in Claude, Settings, Connectors, "Add custom connector".
   - If Tailscale asks to allow Funnel, Aven shows its link. "Go offline", "Quit" and removing Aven close the address. Without Tailscale: where to get it, in plain words.
   - **While online, closing the window keeps Aven running,** with its sign by the clock: "Open Aven", "Go offline", "Quit". "Start with Windows" can be chosen; removing Aven takes it away.

8. **Tried, on Linux and Windows:**
   - a client of the toolkit signs in as an app would: both ways of registering, the code, the token, renewing, "Disconnect";
   - every way in without it: no token, a wrong or old one, a code used twice, a wrong PKCE, another place to send back to, another `Host`, too much, too often.

   Tailscale itself is tried only on the owner's computer.

## Tests

- **Made-up notes only** (`test/fixtures/`), with Hindi, a table, hidden answers, a drawing, a recording, comments and tasks.
- **For each action:** what it gives back, and the library row by row. A read changes nothing; a change changes only its note; "Undo" brings the note back to the byte.
- **Safety:** a note being typed in while an app changes it keeps every letter. The brake stops an app. The 50 ms rule holds while an app makes 200 notes.
- **`realAgent.mjs`,** for the owner's notes, numbers only: every note read whole by `read_note` (every word, in order), and each kind of change made on a copy and undone to the byte.

## Done when

- [ ] Claude's desktop app on Windows, once the extension is in, finds, reads, makes, changes, formats, comments, adds a picture, moves, tags and deletes notes. Every change is in History and can be undone to the byte.
- [ ] An app signed in online does the same. Without signing in, nothing can be read at all, and "Disconnect" stops an app at once.
- [ ] Nothing the owner typed is ever lost to a change by an app.
- [ ] Old notes stay as they are, except where an app was asked to change them.

**Not now.** A copy of the notes on a server, for when the laptop is off. Aven's own helper (phase 11) stays as it is: it proposes, the owner decides.
