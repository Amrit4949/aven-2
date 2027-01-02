/* Who may use the microphone: the window of Aven, for sound only, while a recording is being made. Never a
   camera and never the screen, and no other page at all. */

import type { Session, WebContents } from 'electron';

export function guardMicrophone(
  session: Session,
  listening: (from: WebContents | null) => boolean,
  /** What else may be done, and by which page. */
  other: (permission: string, from: WebContents | null) => boolean,
): void {
  session.setPermissionRequestHandler((from, permission, answer, details) => {
    if (permission !== 'media') return answer(other(permission, from));
    const types = (details as { mediaTypes?: string[] }).mediaTypes ?? [];
    answer(listening(from) && types.length === 1 && types[0] === 'audio');
  });
  session.setPermissionCheckHandler((from, permission, _origin, details) => {
    if (permission === 'media') return listening(from) && details.mediaType === 'audio';
    return String(permission) !== 'display-capture';
  });
}
