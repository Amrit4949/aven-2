/* How far an export has got, and "Stop". Closing it leaves the export going; it says at the end what it wrote. */

import { useApp } from '../state/app';
import { Button, IconButton } from '../ui/controls';
import { useLayer } from '../ui/layers';
import { useDialog } from '../ui/useDialog';
import { useExport } from './run';

export function ExportDialog() {
  const { going, stop } = useExport();
  const set = useApp((s) => s.set);
  const close = () => set({ dialog: null });
  useLayer(close);
  const box = useDialog();
  const done = going?.done ?? 0;
  const total = going?.total ?? 0;
  return (
    <div className="scrim">
      <section ref={box} className="dialog export-dialog" role="dialog" aria-modal="true" aria-label="Export">
        <header className="dialog-head">
          <h2>{going?.what === 'everything' ? 'Exporting everything' : 'Exporting as Markdown'}</h2>
          <IconButton icon="close" label="Close" keys="Esc" onClick={close} />
        </header>
        <div className="dialog-body">
          <p aria-live="polite">
            {total ? `${done.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')} notes` : 'Getting ready…'}
          </p>
          <div
            className="print-bar"
            role="progressbar"
            aria-label="How far it has got"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
          >
            <i style={{ width: `${(100 * done) / Math.max(1, total)}%` }} />
          </div>
        </div>
        <footer className="dialog-foot">
          <Button label="Stop" data-first="" onClick={stop} />
        </footer>
      </section>
    </div>
  );
}
