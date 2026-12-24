# Reference

Parts that were tried and work, kept as starting points. Nothing here is shipped in the app.

| File                   | What it is                                                                                                          | Used in                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `read-old-library.mjs` | Reads everything the old Aven kept on a computer, from a copy of its folder, and proves the original did not change | phase 2                 |
| `make-old-profile.cjs` | Makes a stand-in for the old folder with one made-up record of every kind                                           | tests of phases 2 and 3 |
| `old-page.css`         | How the old app laid a note out, in three ages                                                                      | phase 3                 |

Try them (on Linux put `scripts/app-test.sh` in front and `--no-sandbox` after `electron`):

```
npx electron reference/make-old-profile.cjs tmpdata/old 50 tmpdata/records.json
npx electron reference/read-old-library.mjs tmpdata/old tmpdata/old-work
```

The app's own reader is `src/main/old/profile.ts`, made from the second one.

The second one prints counts and field names, never a word of a note.
It was tried on a folder written by the old app's own Electron 33 and on one written by Electron 45.
It has not been tried on a real old folder yet: that happens on the owner's computer, in phase 2.
