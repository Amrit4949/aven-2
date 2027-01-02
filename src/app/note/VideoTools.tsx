/* Around the videos of the open note: the menu of one, by a right press or the menu key, which reaches all its player
   does and its width; and "Open" on a video that cannot be played here. */

import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { useEffect, useState } from 'react';
import type { VideoAsk } from '../../editor/plugins/videoView';
import { Menu, type MenuRow } from '../ui/Menu';
import { pointAnchor, Popover } from '../ui/layers';
import * as actions from './pictureActions';

const WIDTHS = [25, 50, 75, 100];

export function VideoTools({ editor, readOnly }: { editor: Editor; readOnly: boolean }) {
  const [menu, setMenu] = useState<VideoAsk | null>(null);
  useEffect(() => {
    const el = editor.view.dom;
    const ask = (e: Event) => {
      const asked = (e as CustomEvent<VideoAsk>).detail;
      if (asked.do === 'open') void actions.openFile(asked.id, asked.name);
      else setMenu(asked);
    };
    el.addEventListener('video-ask', ask);
    return () => el.removeEventListener('video-ask', ask);
  }, [editor]);
  if (!menu) return null;
  const { player, pos } = menu;
  // The keys go back to the note before anything is done, as the table's menu does it: else, where the row was pressed
  // before the menu had taken the keys, they were left on nothing, and Ctrl+Z took nothing back.
  const pick = (run: () => void) => () => {
    setMenu(null);
    editor.view.focus();
    run();
  };
  /** One step of undo, and only where the video still stands where it was pressed. */
  const wide = (width: number | null) => {
    const node = editor.state.doc.nodeAt(pos);
    if (node?.type.name !== 'video' || node.attrs.id !== menu.id) return;
    const tr = closeHistory(editor.state.tr).setNodeMarkup(pos, null, { ...node.attrs, width }, node.marks);
    editor.view.dispatch(tr);
    editor.view.dispatch(closeHistory(editor.state.tr));
  };
  const now = Number(editor.state.doc.nodeAt(pos)?.attrs.width) || null;
  const playing: MenuRow[] = player
    ? [
        {
          icon: player.playing ? 'pause' : 'play',
          label: player.playing ? 'Pause' : 'Play',
          onPick: pick(player.toggle),
        },
        { icon: 'back', label: 'Back 10 seconds', onPick: pick(() => player.by(-10)) },
        { icon: 'forward', label: 'Forward 10 seconds', onPick: pick(() => player.by(10)) },
        { icon: 'forward', label: `Speed ${player.speed}×`, hint: 'The next speed', onPick: pick(player.faster) },
        {
          icon: player.muted ? 'sound' : 'soundOff',
          label: player.muted ? 'Sound on' : 'Sound off',
          onPick: pick(player.mute),
        },
        { icon: 'expand', label: 'Full screen', onPick: pick(player.fullScreen) },
      ]
    : [];
  const widths: MenuRow[] = readOnly
    ? []
    : [
        ...WIDTHS.map((w) => ({ label: `${w} % of the page`, on: now === w, onPick: pick(() => wide(w)) })),
        { label: 'Its own size', on: now === null, onPick: pick(() => wide(null)) },
      ];
  const file: MenuRow[] = [
    { icon: 'file', label: 'Open a copy', onPick: pick(() => void actions.openFile(menu.id, menu.name)) },
    { icon: 'bringIn', label: 'Save as…', onPick: pick(() => void actions.saveAs(menu.id, menu.name)) },
  ];
  const gone: MenuRow[] = readOnly
    ? []
    : [{ icon: 'trash', label: 'Delete', danger: true, onPick: pick(() => actions.remove(editor, pos, menu.id)) }];
  return (
    <Popover at={pointAnchor(menu.at!.x, menu.at!.y)} onClose={() => setMenu(null)}>
      <Menu
        label="Video"
        sections={[{ rows: playing }, { title: 'Width', rows: widths }, { rows: file }, { rows: gone }].filter(
          (s) => s.rows.length,
        )}
      />
    </Popover>
  );
}
