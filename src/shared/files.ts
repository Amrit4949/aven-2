/* Pictures and files kept with notes: what the window and the main process both need to say about them. */

/** The largest file a note can be given. */
export const MAX_FILE = 200 * 1024 * 1024;
/** The largest picture that is got from the web, and how long it is waited for. */
export const MAX_WEB = 20 * 1024 * 1024;
export const WEB_TIME = 15_000;
/** A web picture under this many px high or wide is a button or a counting pixel: "Get all" leaves it. */
export const SMALL = 32;

/** The endings of the files a note can play, where the window can play what is in them. */
export const VIDEO_ENDINGS = ['mp4', 'webm', 'mov'];
export const videoName = (name: string) => VIDEO_ENDINGS.includes(/\.([^.]*)$/.exec(name)?.[1]?.toLowerCase() ?? '');

/** The address a picture, recording or video of the library is shown from. */
export const fileUrl = (id: string) => `aven://app/file/${id}`;

/** A file that can run a program. Such a file is never opened from a note: it can only be saved. */
const PROGRAMS = new Set(
  (
    'exe bat cmd com ps1 psm1 psd1 ps1xml vbs vb vbe js jse ws wsf wsh jar msi msp mst msc scr pif cpl lnk url scf inf ' +
    'reg hta chm sct gadget application appref-ms settingcontent-ms library-ms search-ms appx msix appxbundle ' +
    'msixbundle iso img py pyw'
  ).split(' '),
);

/** Windows takes "x.exe." and "x.exe " for x.exe, so the ends are cut before the name is looked at. */
export function isProgram(name: string): boolean {
  const ext = /\.([^./\\]*)$/.exec(name.replace(/[. ]+$/, ''))?.[1]?.toLowerCase();
  return ext !== undefined && PROGRAMS.has(ext);
}

const ENDINGS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
  'audio/webm': 'webm',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/aac': 'aac',
};
/** The name a file is offered under when it is saved: with an ending, or no program would open it. A recording is
    named with its time. A ":" may not stand in the name of a file, and the ".05" of "14.05" is no ending. */
export function nameToSave(name: string, mime: string): string {
  const sound = mime.startsWith('audio/');
  const as = sound ? name.replace(/:/g, '.') : name;
  const ending = ENDINGS[mime];
  const has = sound ? /\.(webm|mp3|m4a|mp4|wav|ogg|opus|aac)$/i : /\.[a-z0-9]{2,5}$/i;
  return ending && !has.test(as) ? `${as}.${ending}` : as;
}

/** "240 KB", "3.4 MB". */
export function sizeName(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString('en-IN', { maximumFractionDigits: 1 })} MB`;
}

export type WebWhy = 'address' | 'gone' | 'refused' | 'slow' | 'large' | 'not-picture' | 'unreachable' | 'small';
/** What became of getting one picture from the web. */
export type WebPicture =
  { ok: true; id: string; width: number | null; height: number | null } | { ok: false; why: WebWhy };

/** The words of a chip for a picture that did not come. */
export const WEB_SAYS: Record<WebWhy, string> = {
  address: 'is no web address',
  gone: 'is not there any more',
  refused: 'was not given by the site',
  slow: 'took too long',
  large: 'is larger than 20 MB',
  'not-picture': 'is not a picture',
  unreachable: 'could not be reached',
  small: 'is very small',
};

/** A file that is in the library now. */
export interface Taken {
  id: string;
  name: string;
  size: number;
  picture: boolean;
  width: number | null;
  height: number | null;
  /** By its name it may be a video: the window tries whether it can play it. */
  video?: boolean;
}
/** What came of taking several files: those kept, and the names of those that were not, with why. */
export interface TakeResult {
  files: Taken[];
  tooLarge: string[];
  failed: string[];
}
