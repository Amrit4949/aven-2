/* Settings: groups on the left, the chosen group on the right. A new group is one more entry in GROUPS. */

import { useEffect, useState, type ReactNode } from 'react';
import { AboutGroup } from './AboutGroup';
import { AgentGroup } from './AgentGroup';
import { AiGroup } from './AiGroup';
import { DriveGroup } from './DriveGroup';
import { ImportGroup } from './ImportGroup';
import { LibraryGroup } from './LibraryGroup';
import { SettingRow } from './SettingRow';
import { WritingGroup } from './WritingGroup';
import { useDialog } from '../ui/useDialog';
import { APP_KEYS, NOTE_KEYS, WRITING_KEYS } from '../keys';
import { useApp } from '../state/app';
import { useReady } from '../state/helper';
import { IconButton, Kbd, Stepper } from '../ui/controls';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/icons';
import { useLayer } from '../ui/layers';
import type { Theme } from '../../shared/api';

export interface Group {
  id: string;
  name: string;
  icon: IconName;
  body: () => ReactNode;
}
const THEMES: { id: Theme; name: string }[] = [
  { id: 'light', name: 'White' },
  { id: 'paper', name: 'Paper' },
  { id: 'dark', name: 'Dark' },
];
const SCALES = [0.9, 1, 1.1, 1.25, 1.4, 1.5];

function Appearance() {
  const { look, setLook } = useApp();
  const step = (by: 1 | -1) =>
    setLook({ scale: SCALES[Math.min(SCALES.length - 1, Math.max(0, SCALES.indexOf(look.scale) + by))] ?? 1 });
  return (
    <>
      <h3>Theme</h3>
      <div className="themes" role="radiogroup" aria-label="Theme">
        {THEMES.map((t) => (
          <button
            type="button"
            key={t.id}
            role="radio"
            aria-checked={look.theme === t.id}
            className="theme"
            onClick={() => setLook({ theme: t.id })}
          >
            <span className="theme-picture" data-theme={t.id}>
              <i />
              <i />
              <i />
            </span>
            <span>{t.name}</span>
          </button>
        ))}
      </div>
      <h3>Size</h3>
      <SettingRow name="App text size" note="Menus, lists and notes together.">
        <Stepper
          value={Math.round(look.scale * 100)}
          unit="%"
          label="App text size"
          onStep={step}
          can={(by) => SCALES[SCALES.indexOf(look.scale) + by] !== undefined}
        />
      </SettingRow>
      <p className="set-note">
        To make the words of one note bigger, open it and press Ctrl =, or use Note options, Appearance.
      </p>
    </>
  );
}

function Shortcuts() {
  const ready = useReady();
  const note = ready ? [...NOTE_KEYS, { label: 'Ask the helper', keys: 'Ctrl+J' }] : NOTE_KEYS;
  const part = (title: string, rows: { label: string; keys: string }[]) => (
    <>
      <h3>{title}</h3>
      <div className="keys">
        {rows.map((r) => (
          <div className="set-row" key={r.label}>
            <span>{r.label}</span>
            <Kbd keys={r.keys.replace('ArrowLeft', '←').replace('ArrowRight', '→')} />
          </div>
        ))}
      </div>
    </>
  );
  return (
    <>
      {part('Anywhere', APP_KEYS)}
      {part('Open note', note)}
      {part('Writing', WRITING_KEYS)}
    </>
  );
}

export const GROUPS: Group[] = [
  { id: 'appearance', name: 'Appearance', icon: 'appearance', body: Appearance },
  { id: 'writing', name: 'Writing', icon: 'pen', body: WritingGroup },
  { id: 'library', name: 'Library and trash', icon: 'folder', body: LibraryGroup },
  { id: 'drive', name: 'Drive copy', icon: 'cloudOk', body: DriveGroup },
  { id: 'ai', name: 'AI helper', icon: 'sparkle', body: AiGroup },
  { id: 'apps', name: 'AI apps', icon: 'plug', body: AgentGroup },
  { id: 'import', name: 'Import and export', icon: 'bringIn', body: ImportGroup },
  { id: 'shortcuts', name: 'Shortcuts', icon: 'keyboard', body: Shortcuts },
  { id: 'about', name: 'About', icon: 'info', body: AboutGroup },
];

export function Settings({ groups = GROUPS, first }: { groups?: Group[]; first?: string }) {
  const set = useApp((s) => s.set);
  const at = useApp((s) => s.settingsAt);
  const [open, setOpen] = useState(first ?? at ?? 'appearance');
  useEffect(() => set({ settingsAt: null }), [set]);
  const close = () => set({ dialog: null });
  useLayer(close);
  const box = useDialog();
  const group = groups.find((g) => g.id === open) ?? (groups[0] as Group);
  const Body = group.body;
  return (
    <div
      className="scrim"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section ref={box} className="dialog settings" role="dialog" aria-modal="true" aria-label="Settings">
        <nav className="set-groups" aria-label="Settings groups">
          <h2>Settings</h2>
          {groups.map((g) => (
            <button
              type="button"
              key={g.id}
              className={`side-row${g === group ? ' is-on' : ''}`}
              aria-current={g === group ? 'page' : undefined}
              data-first={g === group ? '' : undefined}
              onClick={() => setOpen(g.id)}
            >
              <Icon name={g.icon} size={16} />
              <span className="side-label">{g.name}</span>
            </button>
          ))}
        </nav>
        <div className="set-body">
          <header className="dialog-head">
            <h2>{group.name}</h2>
            <IconButton icon="close" label="Close" keys="Esc" onClick={close} />
          </header>
          <div className="set-scroll">
            <Body />
          </div>
        </div>
      </section>
    </div>
  );
}
