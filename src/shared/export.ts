/* What the window and the main process tell each other about getting notes out of Aven. An export only reads the
   library, and never writes over a file. */

import type { Why } from './api';
import type { Refused } from './drive';

/** Which notes go out as Markdown: one, all of a notebook, or all there are. Notes in the trash only one by one. */
export type ExportWhat = { note: string } | { notebook: string } | { all: true };

export type ExportDone =
  /** `name`: the new file or folder in the folder that was chosen. `missing`: pictures and files that are not in the
      library, so that they could not go along. */
  | { how: 'done'; name: string; notes: number; missing: number }
  | { how: 'cancelled' }
  /** What was written until then stays where it is. */
  | { how: 'stopped'; name: string | null }
  | { how: 'refused'; why: Refused }
  /** The path of the folder is too long for the files that go into it. */
  | { how: 'long' }
  | { how: 'wrong'; why: Why };

export const FOLDER_TOO_DEEP = 'That folder lies too deep inside other folders. Choose one with a shorter path.';
