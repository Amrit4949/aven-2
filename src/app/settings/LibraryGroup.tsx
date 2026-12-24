/* Settings, Library and trash. */

import { useEffect, useState } from 'react';
import { TRASH, useApp } from '../state/app';
import { ask } from '../state/ask';
import { library } from '../state/library';
import { Button } from '../ui/controls';
import { SettingRow } from './SettingRow';

const many = (n: number) => `${n.toLocaleString('en-IN')} ${n === 1 ? 'note' : 'notes'}`;

export function LibraryGroup() {
  const { go, set } = useApp();
  const [counts, setCounts] = useState<{ here: number; trashed: number } | null>(null);
  useEffect(() => {
    void Promise.all([library.list({}, 'updated', 1), library.list({ trashed: true }, 'updated', 1)]).then(
      ([here, trashed]) => setCounts({ here: here.total, trashed: trashed.total }),
    );
  }, []);
  return (
    <>
      <h3>Trash</h3>
      <SettingRow
        name={counts ? `${many(counts.trashed)} in the trash` : 'Trash'}
        note="Aven never empties the trash by itself."
      >
        <Button
          label="Open trash"
          onClick={() => {
            set({ dialog: null });
            go(TRASH);
          }}
        />
      </SettingRow>
      <h3>Where your library is</h3>
      <SettingRow name="On this computer" note={counts ? many(counts.here + counts.trashed) : undefined}>
        <Button label="Open folder" onClick={() => void ask('library.openFolder')} />
      </SettingRow>
    </>
  );
}
