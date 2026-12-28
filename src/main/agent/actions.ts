/* The one list of what AI apps can do. Both doors of phase 13b call it as it is: each action's name, its words for the
   app, its inputs as JSON Schema, whether it only reads or may destroy, and one function that takes who asks and the
   checked inputs. */

import { editActions } from './edit';
import { organiseActions } from './organise';
import { readActions } from './read';
import type { Action, Deps } from './types';

export const actionsOf = (deps: Deps): Action[] => [...readActions(deps), ...editActions(deps), ...organiseActions(deps)]; // prettier-ignore

/** The actions as the protocol lists them. */
export const toolsOf = (actions: Action[]) =>
  actions.map((a) => ({
    name: a.name,
    description: a.words,
    inputSchema: a.input,
    annotations: { readOnlyHint: a.reads, destructiveHint: a.destroys },
  }));
