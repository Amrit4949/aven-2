/* What went wrong, in the few ways Aven can say something useful about. SQLite gives its own
   number (`errcode`), files give a word (`code`). */

import type { Why } from '../../shared/api';

export function why(error: unknown): Why {
  const e = error as { errcode?: unknown; code?: unknown } | null | undefined;
  if (typeof e?.errcode === 'number') {
    // The low byte is the kind; the rest only says where it happened.
    if (e.errcode === 8202 || e.errcode === 8458) return 'damaged'; // the disk could not give the bytes back
    switch (e.errcode & 0xff) {
      case 13:
        return 'full';
      case 11:
      case 26:
        return 'damaged';
      case 3: // not allowed
      case 5: // busy
      case 6: // locked
      case 8: // may not be written
        return 'locked';
      case 14:
        return 'missing';
      default:
        return 'other';
    }
  }
  switch (e?.code) {
    case 'ENOSPC':
    case 'EDQUOT':
      return 'full';
    case 'EBUSY':
    case 'EPERM':
    case 'EACCES':
    case 'EROFS':
      return 'locked';
    case 'ENOENT':
      return 'missing';
    default:
      return 'other';
  }
}

/** The same error, with its reason in front, so that it can be read on the other side of a door. */
export function tagged(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  return /^\[[a-z]+\] /.test(message) ? new Error(message) : new Error(`[${why(error)}] ${message}`);
}
