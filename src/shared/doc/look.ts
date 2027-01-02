/** The text sizes a note's page can have, in px on the 16 px scale. */
export const NOTE_SIZES = [12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 28];
/** The size a new note is made with until the owner chooses another. A note that says no size is drawn at 16. */
export const NEW_SIZE = 17;

/** The letter spacing a note can have, in hundredths of its letter size; 0 is the usual, which a note without one
    has. */
export const SPACINGS = [0, 2, 4, 6, 8];
export const spacingOf = (page: { spacing?: unknown }): number => SPACINGS.find((s) => s === page.spacing) ?? 0;
export const spacingWords = (spacing: number): string => (spacing ? `+${spacing}%` : 'Usual');
/** One step wider or narrower. */
export const nextSpacing = (now: number, by: 1 | -1): number => SPACINGS[SPACINGS.indexOf(now) + by] ?? now;
