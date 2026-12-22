/* Half a laptop screen is a common place for Aven: the PDF or the video on one side, the note on
   the other. In a small window one thing is shown at a time: the open note, or the sidebar and list. */

import { useSyncExternalStore } from 'react';

export type WindowSize = 'small' | 'medium' | 'large';
const onResize = (changed: () => void) => {
  window.addEventListener('resize', changed);
  return () => window.removeEventListener('resize', changed);
};
const read = (): WindowSize => (window.innerWidth < 900 ? 'small' : window.innerWidth < 1160 ? 'medium' : 'large');

export function useWindowSize(): WindowSize {
  return useSyncExternalStore(onResize, read);
}
