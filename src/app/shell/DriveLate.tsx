/* A quiet line at the foot of the sidebar, only while the Drive copy is more than a day behind. */

import { useEffect, useState } from 'react';
import { useApp } from '../state/app';
import { ask } from '../state/ask';
import { Row } from './SideRow';

const EVERY = 5 * 60_000;

export function DriveLate() {
  const set = useApp((s) => s.set);
  // Looked at anew when Settings is closed: there it may have been put right.
  const inSettings = useApp((s) => s.dialog === 'settings');
  const [behind, setBehind] = useState(false);
  useEffect(() => {
    const look = () => void ask('drive.state').then((s) => setBehind(s.behind), () => undefined); // prettier-ignore
    look();
    const again = setInterval(look, EVERY);
    return () => clearInterval(again);
  }, [inSettings]);
  if (!behind) return null;
  return (
    <div className="side-late">
      <Row
        icon="cloudWait"
        label="Drive copy is behind"
        onClick={() => set({ dialog: 'settings', settingsAt: 'drive' })}
      />
    </div>
  );
}
