/* Settings, Writing: the words in pictures. Reading them happens on this computer; here it is turned off, and seen
   how far it is. */

import { useEffect, useState } from 'react';
import type { PictureCounts } from '../../shared/ocr/words';
import { useApp } from '../state/app';
import { library } from '../state/library';
import { Switch } from '../ui/controls';
import { SettingRow } from './SettingRow';

const NAME = 'Read the words in pictures';

export function PicturesSetting() {
  const { settings, setSetting } = useApp();
  const read = (settings.pictures as { read?: boolean } | undefined)?.read !== false;
  const [counts, setCounts] = useState<PictureCounts | null>(null);
  useEffect(() => {
    let left = false;
    const count = () =>
      void library.pictureCounts().then(
        (c) => !left && setCounts(c),
        () => undefined,
      );
    count();
    // The reading goes on while this is looked at.
    const again = setInterval(count, 2000);
    return () => {
      left = true;
      clearInterval(again);
    };
  }, []);
  const far = counts && ` ${counts.read} read, ${counts.waiting} waiting.`;
  const when = read && counts?.waiting ? ' They are read while you are away from the computer, not on battery.' : '';
  return (
    <>
      <h3>Pictures</h3>
      <SettingRow name={NAME} note={`On this computer. Nothing is sent.${far ?? ''}${when}`}>
        <Switch on={read} label={NAME} onToggle={(on) => setSetting('pictures', { read: on })} />
      </SettingRow>
    </>
  );
}
