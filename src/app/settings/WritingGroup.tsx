/* Settings, Writing: the look of new notes, and what the pen does by itself. Notes there already keep theirs. */

import { NOTE_SIZES, nextSpacing, spacingOf, spacingWords } from '../../shared/doc/look';
import type { PageLook } from '../../main/library/library';
import { useApp } from '../state/app';
import { writingOf } from '../state/writing';
import { Segmented, Stepper, Switch } from '../ui/controls';
import { PicturesSetting } from './PicturesSetting';
import { SettingRow } from './SettingRow';

export function WritingGroup() {
  const { settings, setSetting, look, setLook } = useApp();
  const writing = writingOf(settings);
  const size = writing.size ?? 16;
  const spacing = spacingOf(writing);
  const change = (part: PageLook & { tidy?: boolean }) => setSetting('writing', { ...writing, ...part });
  const after = (by: 1 | -1) => (by > 0 ? NOTE_SIZES.find((s) => s > size) : NOTE_SIZES.findLast((s) => s < size));
  const step = (by: 1 | -1) => {
    const next = after(by);
    if (next) change({ size: next });
  };
  return (
    <>
      <h3>New notes</h3>
      <SettingRow name="Usual text size" note="Notes there already keep the size they have.">
        <Stepper value={size} label="Usual text size" onStep={step} can={(by) => after(by) !== undefined} />
      </SettingRow>
      <SettingRow name="Usual letter spacing" note="Notes there already keep theirs. Hindi is never spaced.">
        <Stepper
          value={spacing}
          show={spacingWords(spacing)}
          label="Usual letter spacing"
          onStep={(by) => change({ spacing: nextSpacing(spacing, by) })}
          can={(by) => nextSpacing(spacing, by) !== spacing}
        />
      </SettingRow>
      <SettingRow name="Page width">
        <Segmented
          label="Page width"
          value={writing.width ?? 'standard'}
          options={[
            { id: 'standard', label: 'Standard' },
            { id: 'wide', label: 'Wide' },
          ]}
          onPick={(width) => change({ width })}
        />
      </SettingRow>
      <SettingRow name="Paper">
        <Segmented
          label="Paper"
          value={writing.paper ?? 'blank'}
          options={[
            { id: 'blank', label: 'Blank' },
            { id: 'ruled', label: 'Ruled' },
            { id: 'grid', label: 'Grid' },
          ]}
          onPick={(paper) => change({ paper })}
        />
      </SettingRow>
      <SettingRow name="Font">
        <Segmented
          label="Font"
          value={writing.font ?? 'sans'}
          options={[
            { id: 'sans', label: 'Sans' },
            { id: 'serif', label: 'Serif' },
            { id: 'mono', label: 'Mono' },
          ]}
          onPick={(font) => change({ font })}
        />
      </SettingRow>
      <h3>While writing</h3>
      <SettingRow
        name="Tidy up text pasted from a PDF"
        note="Broken lines are joined and bullet signs become bullets. Undo shows the text as it came."
      >
        <Switch
          on={writing.tidy ?? true}
          label="Tidy up text pasted from a PDF"
          onToggle={(tidy) => change({ tidy })}
        />
      </SettingRow>
      <SettingRow name="Smart lines" note="A pen line under words becomes a real underline, a loop becomes a ring.">
        <Switch on={look.penSmart} label="Smart lines" onToggle={(penSmart) => setLook({ penSmart })} />
      </SettingRow>
      <PicturesSetting />
    </>
  );
}
