/* "Print or save as PDF": the pages as they will be, and the choices beside them. The choices are remembered on this
   computer. Looking here changes nothing. */

import { useEffect, useRef, useState } from 'react';
import '../../print/print.css';
import { answerTablesIn, Paper } from '../../print/render';
import { fileUrl } from '../../shared/files';
import { PRINT_SIZES, printOptions, type PrintOptions, type PrintPreview } from '../../shared/print';
import { useApp } from '../state/app';
import { ask } from '../state/ask';
import { Button, IconButton, Segmented, Stepper, Switch } from '../ui/controls';
import { useDialog } from '../ui/useDialog';
import { useLayer } from '../ui/layers';
import { useRun } from './run';

/** The width of an A4 sheet on screen, and a page with the gap under it, as the preview draws them. */
const SHEET = (210 / 25.4) * 96;
const PAGE_STEP = (297 / 25.4) * 96 + 8;
const COLUMN_STEP = ((261 + 36) / 25.4) * 96 + 8;

/** The pages, drawn as they will be printed. Columns stand for pages: what may not be cut on paper is not cut here. */
function Pages({ preview, options }: { preview: PrintPreview; options: PrintOptions }) {
  const view = useRef<HTMLDivElement>(null);
  const sheets = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pages, setPages] = useState(0);

  useEffect(() => {
    const box = view.current!;
    const size = new ResizeObserver(() => setZoom(Math.min(1, Math.max(0.2, (box.clientWidth - 32) / SHEET))));
    size.observe(box);
    return () => size.disconnect();
  }, []);

  useEffect(() => {
    let stale = false;
    const holder = sheets.current!;
    const paper = new Paper(preview.head, options, { fileUrl });
    for (const note of preview.notes) paper.add(note);
    paper.finish();
    // A preview is only looked at: no link to press or reach by Tab, no box to tick.
    for (const link of paper.el.querySelectorAll('a[href]')) link.removeAttribute('href');
    for (const box of paper.el.querySelectorAll('input')) box.tabIndex = -1;
    holder.replaceChildren(paper.el);
    void paper.ready().then(() => {
      if (!stale) setPages(Math.max(1, Math.ceil((paper.el.offsetHeight + 8) / COLUMN_STEP)));
    });
    return () => {
      stale = true;
    };
  }, [preview, options]);

  return (
    <div className="print-view" ref={view} tabIndex={0} aria-label="The pages as they will be printed">
      <div
        className="print-sheets on-paper"
        data-pages={pages}
        style={{ zoom, height: pages ? pages * PAGE_STEP - 8 : undefined }}
        ref={sheets}
      />
    </div>
  );
}

function Row({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="print-row">
      <span>{name}</span>
      {children}
    </div>
  );
}

export function PrintDialog() {
  const { ids, going, choose, send, stop } = useRun();
  const kept = useApp((s) => s.look.print);
  const set = useApp((s) => s.set);
  const [preview, setPreview] = useState<PrintPreview | null>(null);
  const [options, setOptions] = useState(() => printOptions(kept));
  const close = () => set({ dialog: null });
  useLayer(close);
  const box = useDialog();

  const pick = (part: Partial<PrintOptions>) => {
    const next = { ...options, ...part };
    setOptions(next);
    choose(next);
  };
  useEffect(() => {
    let stale = false;
    void ask('print.preview', ids, options).then((p) => {
      if (!stale) setPreview(p);
    });
    return () => {
      stale = true;
    };
    // Only what changes the words of the preview asks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, options.list]);

  const all = preview !== null && preview.notes.length === preview.total;
  const answers = !all || preview.notes.some((n) => JSON.stringify(n.doc).includes('"type":"details"'));
  const tables = preview ? answerTablesIn(preview.notes) : 0;
  const size = PRINT_SIZES.indexOf(options.size);
  // A new note that was never typed in is not in the library: there is nothing to put on paper.
  const nothing = preview !== null && preview.notes.length === 0;
  const why = nothing ? 'There is nothing to print yet' : undefined;

  return (
    <div
      className="scrim"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        ref={box}
        className="dialog print-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Print or save as PDF"
      >
        <header className="dialog-head">
          <h2>Print or save as PDF</h2>
          <IconButton icon="close" label="Close" keys="Esc" onClick={close} />
        </header>
        <div className="print-body">
          {preview ? <Pages preview={preview} options={options} /> : <div className="print-view" />}
          <div className="print-side">
            <div className="print-choices">
              {nothing && <p className="print-note">There is nothing to print yet: the note is empty.</p>}
              <Row name="Letters">
                <Stepper
                  value={options.size}
                  unit=" pt"
                  label="Letters"
                  onStep={(by) => pick({ size: PRINT_SIZES[size + by] ?? options.size })}
                  can={(by) => PRINT_SIZES[size + by] !== undefined}
                />
              </Row>
              <Row name="Hidden answers">
                {answers ? (
                  <Segmented
                    label="Hidden answers"
                    value={options.answers}
                    options={[
                      { id: 'shown', label: 'Shown' },
                      { id: 'hidden', label: 'Hidden' },
                      { id: 'end', label: 'At the end' },
                    ]}
                    onPick={(a) => pick({ answers: a })}
                  />
                ) : (
                  <p className="print-note">There are none in these notes.</p>
                )}
              </Row>
              {answers && options.answers !== 'shown' && tables > 0 && (
                <p className="print-note">
                  {tables === 1 ? 'One table of one cell looks' : `${tables} tables of one cell look`} like an answer
                  and {tables === 1 ? 'is' : 'are'} printed as a table. To treat {tables === 1 ? 'it' : 'them'} as
                  answers, use “Turn answer tables into hidden answers” in the note’s ⋯ menu.
                </p>
              )}
              <Row name="Pen marks">
                <Switch on={options.marks} label="Show pen marks" onToggle={(marks) => pick({ marks })} />
              </Row>
              <Row name="Ink">
                <Segmented
                  label="Ink"
                  value={options.black ? 'black' : 'colours'}
                  options={[
                    { id: 'colours', label: 'Colours' },
                    { id: 'black', label: 'Black' },
                  ]}
                  onPick={(c) => pick({ black: c === 'black' })}
                />
              </Row>
              {preview && preview.total > 1 && (
                <Row name="List of notes in front">
                  <Switch on={options.list} label="List of notes in front" onToggle={(list) => pick({ list })} />
                </Row>
              )}
              {preview && !all && (
                <p className="print-note">
                  The first {preview.notes.length} notes are shown. All {preview.total.toLocaleString('en-IN')} are
                  printed.
                </p>
              )}
            </div>
            {going ? (
              <div className="print-going">
                <p aria-live="polite">
                  {going.done < going.total
                    ? `${going.done.toLocaleString('en-IN')} of ${going.total.toLocaleString('en-IN')} notes`
                    : 'Making the pages…'}
                </p>
                <div
                  className="print-bar"
                  role="progressbar"
                  aria-label="How far it has got"
                  aria-valuemin={0}
                  aria-valuemax={going.total}
                  aria-valuenow={going.done}
                >
                  <i style={{ width: `${(100 * going.done) / Math.max(1, going.total)}%` }} />
                </div>
                <Button label="Stop" onClick={stop} />
              </div>
            ) : (
              <div className="print-buttons">
                <Button label="Print" disabled={nothing} data-tip={why} onClick={() => void send('paper')} />
                <Button
                  kind="primary"
                  label="Save as PDF"
                  data-first=""
                  disabled={nothing}
                  data-tip={why}
                  onClick={() => void send('pdf')}
                />
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
