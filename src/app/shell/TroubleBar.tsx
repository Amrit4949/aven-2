/* One bar over everything. While words cannot be saved it says why and what to do, and goes by
   itself once a save works. Other trouble stands in it until it is closed. */

import { useEffect } from 'react';
import { PLAIN, UNSAVED } from '../../shared/trouble';
import { useApp } from '../state/app';
import { Trouble } from '../state/trouble';
import { IconButton } from '../ui/controls';
import { Icon } from '../ui/Icon';

export function TroubleBar() {
  const { saving, why, news, set } = useApp();
  useEffect(() => {
    // Whatever was asked of the library and failed with nobody waiting for the answer is said here.
    const failed = (e: PromiseRejectionEvent) => {
      if (!(e.reason instanceof Trouble)) return;
      e.preventDefault();
      set({ news: `That could not be done: ${PLAIN[e.reason.why]}.` });
    };
    window.addEventListener('unhandledrejection', failed);
    return () => window.removeEventListener('unhandledrejection', failed);
  }, [set]);
  const unsaved = saving === 'trouble' && why ? UNSAVED[why] : null;
  if (!unsaved && !news) return null;
  return (
    <div className="trouble-bar" role="alert">
      <Icon name="warning" size={18} />
      <p>
        <b>{unsaved ? unsaved.what : news}</b>
        {unsaved && <span> {unsaved.todo}</span>}
      </p>
      {!unsaved && <IconButton icon="close" label="Close" small onClick={() => set({ news: null })} />}
    </div>
  );
}
