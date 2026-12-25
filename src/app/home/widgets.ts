/* The parts of Home: their order and which are hidden, kept in the library as the setting `home`. */

export const WIDGETS = {
  recent: 'Recent notes',
  pinned: 'Pinned notes',
  tasks: 'My tasks',
  quick: 'Quick note',
  scratch: 'Scratch pad',
} as const;
export type WidgetId = keyof typeof WIDGETS;
export interface HomeLook {
  order: WidgetId[];
  hidden: WidgetId[];
}
const HIDDEN_AT_FIRST: WidgetId[] = ['pinned'];

const known = (list: unknown): WidgetId[] =>
  Array.isArray(list) ? list.filter((id): id is WidgetId => typeof id === 'string' && Object.hasOwn(WIDGETS, id)) : [];

/** Whatever is saved, every part is in the order once. A name that is not known is left out; a part that is not
    named yet stands at the end, hidden or not as it is at first. */
export function readHome(saved: unknown): HomeLook {
  const from = (saved ?? {}) as Partial<HomeLook>;
  const named = known(from.order);
  const fresh = (Object.keys(WIDGETS) as WidgetId[]).filter((id) => !named.includes(id));
  return {
    order: [...new Set([...named, ...fresh])],
    hidden: [...new Set([...known(from.hidden), ...fresh.filter((id) => HIDDEN_AT_FIRST.includes(id))])],
  };
}

export const movedWidget = (now: HomeLook, id: WidgetId, to: number): HomeLook => {
  const order = now.order.filter((x) => x !== id);
  order.splice(to, 0, id);
  return { ...now, order };
};
