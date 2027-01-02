/* Pictures, files and recordings are shown from the library by their id, and drawing boxes from their strokes. */

import type { Extensions } from '@tiptap/core';
import { fileView } from '../../editor/plugins/fileView';
import { drawingView } from '../../editor/plugins/drawingView';
import { pictureView } from '../../editor/plugins/pictureView';
import { recordingView } from '../../editor/plugins/recordingView';
import { videoView } from '../../editor/plugins/videoView';
import { Attachment, Drawing, Picture, Recording, Video } from '../../editor/schema/nodes';
import { fileUrl } from '../../shared/files';
import { library } from '../state/library';
import { watchWeb, webState } from '../state/webPictures';
import { ICONS } from '../ui/icons';

/** The icon of a chip, drawn without React: chips stand inside the note. */
const icon = (name: keyof typeof ICONS) => () => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [key, value] of Object.entries({
    class: 'icon',
    width: '16',
    height: '16',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.75',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  }))
    svg.setAttribute(key, value);
  svg.appendChild(document.createElementNS(ns, 'path')).setAttribute('d', ICONS[name]);
  return svg;
};

const files = {
  size: (id: string) =>
    library
      .filesInfo([id])
      .then((found) => found[0]?.size ?? null)
      .catch(() => null),
};

const recordings = {
  facts: (id: string) =>
    library
      .filesInfo([id])
      .then((found) => (found[0] ? { seconds: found[0].seconds ?? null } : null))
      .catch(() => null),
  there: (id: string) =>
    fetch(fileUrl(id), { headers: { Range: 'bytes=0-0' } }).then(
      (answer) => answer.status !== 404,
      () => true,
    ),
  icon: (name: 'play' | 'pause' | 'more') => icon(name)(),
};

const videos = {
  there: recordings.there,
  icon: (name: 'play' | 'pause' | 'sound' | 'soundOff' | 'expand') => icon(name)(),
};

export const withPictures = (schema: Extensions): Extensions =>
  schema.map((e) => {
    if (e.name === 'picture')
      return Picture.extend({
        addNodeView: () => pictureView({ url: async (id) => fileUrl(id), web: webState, watch: watchWeb }),
      });
    if (e.name === 'drawing') return Drawing.extend({ addNodeView: () => drawingView });
    if (e.name === 'attachment') return Attachment.extend({ addNodeView: () => fileView(files, icon('file')) });
    if (e.name === 'recording') return Recording.extend({ addNodeView: () => recordingView(recordings) });
    if (e.name === 'video') return Video.extend({ addNodeView: () => videoView(videos) });
    return e;
  });
