/* Settings, About, as both sides of the door know it. */

export interface AboutState {
  /** The name Aven is shown by. */
  name: string;
  version: string;
  /** Where the library is, for the person to see. It goes into nothing that is sent. */
  folder: string;
}
/** A package or letter that goes into the installer, with the text that must go with it. */
export interface Licence {
  name: string;
  version: string;
  license: string;
  text: string;
}
