/* The pieces of the helper's answer as they come from the main process, handed to the box that asked. */

export const asking: { piece: ((id: string, text: string) => void) | null } = { piece: null };
