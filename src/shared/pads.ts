/* The scratch pads on Home, kept as the setting `scratchPads`. Before there were several, there was one
   text in the setting `scratchPad`: it becomes the first. */

export interface Pad {
  id: string;
  title: string;
  text: string;
}
export const PAD = 'Scratch pad';

export function padsOf(settings: Record<string, unknown>): Pad[] {
  const { scratchPads: pads, scratchPad: only } = settings;
  if (Array.isArray(pads) && pads.length) return pads as Pad[];
  return [{ id: 'first', title: PAD, text: typeof only === 'string' ? only : '' }];
}
