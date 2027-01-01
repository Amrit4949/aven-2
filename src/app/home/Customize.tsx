/* "Customize Home": which parts it shows, and in which order. Home behind it follows at once. */

import { useApp } from '../state/app';
import { Button, IconButton, Switch } from '../ui/controls';
import { dragged, dropOn } from '../ui/drag';
import { Icon } from '../ui/Icon';
import { useLayer } from '../ui/layers';
import { useDialog } from '../ui/useDialog';
import { movedWidget, readHome, WIDGETS, type HomeLook, type WidgetId } from './widgets';

export function Customize() {
  const settings = useApp((s) => s.settings);
  const setSetting = useApp((s) => s.setSetting);
  const set = useApp((s) => s.set);
  const close = () => set({ dialog: null });
  useLayer(close);
  const box = useDialog();
  const look = readHome(settings.home);
  const save = (next: HomeLook | null) => setSetting('home', next);
  const atFirst = JSON.stringify(look) === JSON.stringify(readHome(null));
  const move = (id: WidgetId, to: number) => save(movedWidget(look, id, to));
  return (
    <div
      className="scrim"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section ref={box} className="dialog customize" role="dialog" aria-modal="true" aria-label="Customize Home">
        <header className="dialog-head">
          <h2>Customize Home</h2>
          <IconButton icon="close" label="Close" keys="Esc" onClick={close} />
        </header>
        <ul className="custom-list">
          {look.order.map((id, i) => (
            <li
              key={id}
              data-widget={id}
              {...dragged('aven/widget', id)}
              {...dropOn({
                'aven/widget': {
                  spot: (from, upper) => (from === id ? null : upper ? 'before' : 'after'),
                  drop: (from, spot) => {
                    const without = look.order.filter((x) => x !== from);
                    move(from as WidgetId, without.indexOf(id) + (spot === 'after' ? 1 : 0));
                  },
                },
              })}
            >
              <span className="custom-grip" data-tip="Drag to another place">
                <Icon name="grip" size={16} />
              </span>
              <span className="custom-name">{WIDGETS[id]}</span>
              <IconButton
                icon="up"
                label={i ? `Move ${WIDGETS[id]} up` : `${WIDGETS[id]} is the first already`}
                small
                disabled={!i}
                onClick={() => move(id, i - 1)}
              />
              <IconButton
                icon="down"
                label={i < look.order.length - 1 ? `Move ${WIDGETS[id]} down` : `${WIDGETS[id]} is the last already`}
                small
                disabled={i === look.order.length - 1}
                onClick={() => move(id, i + 1)}
              />
              <Switch
                on={!look.hidden.includes(id)}
                label={`Show ${WIDGETS[id]}`}
                onToggle={(on) =>
                  save({ ...look, hidden: on ? look.hidden.filter((x) => x !== id) : [...look.hidden, id] })
                }
              />
            </li>
          ))}
        </ul>
        <footer className="dialog-foot">
          <Button
            kind="quiet"
            label="As it was at first"
            disabled={atFirst}
            data-tip={atFirst ? 'Home is as it was at first' : undefined}
            onClick={() => {
              save(null);
              // It is greyed now, and a greyed button would let the keys fall out of the dialog.
              box.current?.querySelector<HTMLElement>('[data-first]')?.focus();
            }}
          />
          <Button kind="secondary" label="Done" data-first="" onClick={close} />
        </footer>
      </section>
    </div>
  );
}
