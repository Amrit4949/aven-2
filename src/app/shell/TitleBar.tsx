import { useApp } from '../state/app';
import { IconButton } from '../ui/controls';
import { Mark } from '../ui/Icon';

export function TitleBar() {
  const { past, next, back, forward } = useApp();
  return (
    <header className="title-bar" role="toolbar" aria-label="Aven">
      <span className="title-mark">
        <Mark size={18} />
      </span>
      <IconButton icon="back" label="Back" keys="Alt+←" small disabled={!past.length} onClick={back} />
      <IconButton icon="forward" label="Forward" keys="Alt+→" small disabled={!next.length} onClick={forward} />
    </header>
  );
}
