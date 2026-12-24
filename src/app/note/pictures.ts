/* Pictures and recordings are shown from the library by their id. */

import type { Extensions } from '@tiptap/core';
import { pictureView } from '../../editor/plugins/pictureView';
import { Picture } from '../../editor/schema/nodes';

/** The address a picture or recording of the library is shown from. */
export const fileUrl = (id: string) => `aven://app/file/${id}`;

export const withPictures = (schema: Extensions): Extensions =>
  schema.map((e) =>
    e.name === 'picture' ? Picture.extend({ addNodeView: () => pictureView({ url: async (id) => fileUrl(id) }) }) : e,
  );
