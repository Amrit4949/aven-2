/** The name of a key press as the shortcut lists write it: "ctrl+shift+f". */
export function keyName(e: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'key'>): string {
  const held = [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : ''];
  return [...held, e.key].filter(Boolean).join('+').toLowerCase();
}
