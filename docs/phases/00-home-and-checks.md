# Phase 00: a home, and checks that run by themselves

**Goal.** The project lives in a repository. Every push is checked on Linux, every finished piece of work on a real Windows machine, and an installer that has already been started once on Windows can be downloaded.

**Read.** `CLAUDE.md`, `package.json`, `scripts/`, `test/app/app.mjs`.

**The owner gets.** An installer to try. Nothing in the app changes.

## Steps

1. **Repository.** It exists: a private one on GitHub, and `main` holds the starter. Look once that no library, profile or real note is in it (`git ls-files`, `git status --ignored`). `.gitattributes` keeps line ends the same on Windows; without it the format check fails there.

2. **`.github/workflows/check.yml`**: on every push except to `windows-results`, and by hand (`workflow_dispatch`); `permissions: contents: read`; one run per branch at a time. Look up the newest major version of `actions/checkout`, `actions/setup-node`, `actions/upload-artifact` and `actions/download-artifact`. Node 24, npm cache on, `shell: bash`, a `timeout-minutes` for each job.
   - Both test jobs: `npm ci`, then `node node_modules/electron/install.js` (since version 42 the package fetches the program only at first use).
   - **Linux**, always: `types`, `lint`, `npx prettier --check .`, `npm test`, `scripts/app-test.sh npm run test:app`.
   - **Windows**, by hand or when the newest commit says so (`contains(github.event.head_commit.message, '[windows]')`): `npm test`, `npm run test:app`, `npm run installer`, then steps 3 and 4. What it prints also goes into `look/log.txt` (`2>&1 | tee -a look/log.txt`; `shell: bash` still sees the failure).
   - **Report**, after Windows, also after a red one, and the only job with `contents: write`: puts the folder `look/` on the branch `windows-results`, always as its one and only commit (a fresh `git init`, a push with force to that branch and no other). GitHub keeps logs and uploads on servers a cloud session may not reach (`*.blob.core.windows.net`), but a branch can always be fetched: `git fetch origin windows-results`, `git show FETCH_HEAD:log.txt`, and for the pictures `git archive FETCH_HEAD | tar -x -C <scratch folder>`.
   - **The installer** is uploaded by itself, only when all before it was green, and kept 5 days. It cannot go on the branch: GitHub refuses a file over 100 MB, and it has 113.
   - **Cost.** A free account has $12 of computing and 500 MB of uploads a month (December 2026; a Linux minute costs $0.006, a Windows minute $0.010, uploads count by the hour). So ask for Windows when a step is ready, not at every commit.
   - The button "Run workflow" appears only once the file is on `main`; until then use `[windows]`. If GitHub refuses the push because of the workflow file (such files need a permission of their own), push the rest and give the owner the finished text with the way: "Add file", "Create new file", `.github/workflows/check.yml`.

3. **`test/app/installed.mjs`**: tries what the owner will really get. Installs with `installer\Aven-Setup-<version>.exe /S` and waits for it; finds `%LOCALAPPDATA%\Programs\aven-library\Aven 2.exe`; starts it with `startApp(profile, { program })` (a new option: the path of the program, and then no `'.'` in the arguments); types a note; closes; looks for the words in `library.db`; starts again and sees them. It must also check that `%LOCALAPPDATA%\Programs\Aven` and `%APPDATA%\Aven` were not made or touched. Then it runs the installer a second time over the first and looks again.

4. **Pictures.** `test/app/pictures.mjs`: Home, a note, the list, Settings, in White and Dark, at 1360 and 683 px. On Windows also one of the whole screen with PowerShell (`System.Drawing`, `CopyFromScreen`), because the Windows buttons in the title bar are not part of the page. If the machine has no screen, say so in the output and go on. They go into `look/`.

5. **Mend what Windows shows.** Expect: a file still held for a moment after closing, `\` in paths, another height of the title bar, other line breaks with other fonts. Mend the cause, not the check.

## Look at it

The pictures from Windows: are the three Windows buttons on the same ground as the title bar, in White, Paper and Dark? Is anything under them? Are Hindi signs whole?

## Done when

- [ ] Both jobs are green on a change that touched nothing but a comment.
- [ ] A push with a broken test is red (try it on your branch, then take it back).
- [ ] The log and the pictures of a Windows run were read in the session from `windows-results`, those of a red run too.
- [ ] The installed app kept a note over a restart and over installing again.
- [ ] The old app's folders were not touched.
- [ ] The installer can be downloaded from the page of the run, under "Artifacts", and `docs/progress.md` says how the owner gets and starts it: Windows warns that it does not know the maker; "More info", "Run anyway".

**Not now.** Signing the installer, updates by themselves, releases.
