# Checking a finished phase

For the reviewer: a fresh session, not the one that built it. `npm run where` shows the branch of the phase; merge it into the branch of this session. Read `docs/progress.md`, the phase file, and what is new (`git log origin/main..`, `git diff origin/main...`). Then:

1. **Run it.** `npm run check` from a clean copy (`git clone` into a scratch folder, then as in `CLAUDE.md`). Not "it should pass": the output. The Windows job of this phase must be green too (`gh run list --branch <branch>`).
2. **Use it.** Start the app on a scratch library and walk through the phase's "Done when" list, each line, by hand or by a script that presses real keys. In White and Dark, at 1360 and 683 px.
3. **Try to break it.** Empty, very long, Hindi, emoji, a note of 60 KB, 2,000 notes, two quick presses, Escape half-way, closing in the middle, the disk full, a file missing.
4. **Look for lost notes.** Any new write outside a `tx`? Any change to a note by only looking at it? Any `DELETE FROM notes`, `versions`, `legacy`? Any test that was weakened or skipped? Any new address the app asks?
5. **Look at the pictures** with the ten questions at the end of `docs/design.md`.

Write into `docs/progress.md`: what holds, and each fault with how to see it (what to press, what happens, what should happen), the ones that can lose or change notes first. Small faults: mend them now, each with a check that would have caught it. Large ones: leave them to a new session with your description.

A phase is finished when every line of "Done when" was seen to work, not when the code looks right.

## The installer of the last run

A Windows run keeps its installer for 1 day only, because GitHub's free storage is small. The one the owner downloads must stay 5 days. So the commit that starts the review's last Windows run has both marks in its message: `[windows] [keep]`. A run started by hand ("Run workflow") keeps it 5 days too.

Wait until that run is green before the next push to the same branch: a new push stops a run that is still going. If the review changed nothing, it still needs this run. Make it with a commit of the progress entry, not with an empty commit. Give the owner the address of this run and the day until which "Aven-Setup" is there.

## Then bring it into `main`

The next session starts from `main`, so a phase that is not there does not exist for it.

**It is finished.** Set "Next" in `docs/progress.md` to the following phase, commit, push the branch, then `git push origin HEAD:main`. Never with force: if `main` has moved, merge it in and run the checks again. If this session may not push to `main`, make a pull request and merge it (`gh pr create`, `gh pr merge --merge`). If that is refused too, give the owner the address of the pull request and name the button to press.

**Something large is left.** Leave `main` as it is. Commit and push your entry, and give the owner the line for the next session: "Continue phase 04. Read docs/progress.md first."
