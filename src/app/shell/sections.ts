/* The sections of the sidebar below Home, Notes and Tasks: their order and which are hidden, kept in the
   library as the setting `sections`. */

export const SECTIONS = { pinned: 'Pinned', notebooks: 'Notebooks', tags: 'Tags', searches: 'Searches' } as const;
export type SectionId = keyof typeof SECTIONS;
export interface Sections {
  order: SectionId[];
  hidden: SectionId[];
}

const known = (list: unknown): SectionId[] =>
  Array.isArray(list) ? list.filter((id): id is SectionId => typeof id === 'string' && id in SECTIONS) : [];

/** Whatever is saved, every section is in the order once: one added by a later Aven stands at the end. */
export function readSections(saved: unknown): Sections {
  const from = (saved ?? {}) as Partial<Sections>;
  const order = [...new Set([...known(from.order), ...(Object.keys(SECTIONS) as SectionId[])])];
  return { order, hidden: known(from.hidden) };
}

export const movedSection = (now: Sections, id: SectionId, to: number): Sections => {
  const order = now.order.filter((x) => x !== id);
  order.splice(to, 0, id);
  return { ...now, order };
};
