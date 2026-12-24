/* One line in Settings: what it is on the left, what one can do with it on the right. */

import type { ReactNode } from 'react';

export function SettingRow({ name, note, children }: { name: string; note?: string; children: ReactNode }) {
  return (
    <div className="set-row">
      <div>
        <b>{name}</b>
        {note && <p>{note}</p>}
      </div>
      <div className="set-control">{children}</div>
    </div>
  );
}
