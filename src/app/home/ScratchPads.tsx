/* Places to write a few words down that belong to no note. With more than one, small tabs stand over them. */

import { useEffect, useRef, useState } from 'react';
import { PAD, padsOf, type Pad } from '../../shared/pads';
import { useApp } from '../state/app';
import { IconButton } from '../ui/controls';
import { Menu } from '../ui/Menu';
import { Popover, useLayer, useMenu } from '../ui/layers';
import { onlyWindowLeft } from '../ui/onlyWindowLeft';
import { useKept } from './useKept';

/** Changes the pads as they are at this moment, not as they were when the page was drawn. */
function change(by: (pads: Pad[]) => Pad[]): void {
  const { settings, setSetting } = useApp.getState();
  setSetting('scratchPads', by(padsOf(settings)));
}
const put = (id: string, part: Partial<Pad>) => change((all) => all.map((p) => (p.id === id ? { ...p, ...part } : p)));

export function ScratchPads() {
  const settings = useApp((s) => s.settings);
  const opened = useApp((s) => s.opened);
  const pads = padsOf(settings);
  const [chosen, setChosen] = useState('');
  const [naming, setNaming] = useState(false);
  const menu = useMenu();
  const pad = pads.find((p) => p.id === chosen) ?? (pads[0] as Pad);
  const several = pads.length > 1;

  const add = () => {
    const id = crypto.randomUUID();
    const used = new Set(pads.map((p) => p.title));
    let n = pads.length + 1;
    while (used.has(`Pad ${n}`)) n += 1;
    change((all) => [...all, { id, title: `Pad ${n}`, text: '' }]);
    setChosen(id);
  };
  const arrows = (e: React.KeyboardEvent) => {
    const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!by || naming) return;
    e.preventDefault();
    const next = pads[(pads.indexOf(pad) + by + pads.length) % pads.length] as Pad;
    setChosen(next.id);
    e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[pads.indexOf(next)]?.focus();
  };

  return (
    <section className="widget" aria-label={PAD}>
      <h2 className="pad-head">
        <span>{several ? 'Scratch pads' : PAD}</span>
        <span>
          <IconButton icon="plus" label="New scratch pad" small onClick={add} />
          <IconButton icon="more" label="This scratch pad" small onClick={menu.toggle} aria-haspopup="menu" />
        </span>
      </h2>
      {menu.anchor && (
        <Popover at={menu.anchor} onClose={menu.close} placement="bottom-end">
          <Menu
            label="This scratch pad"
            sections={[
              {
                rows: [
                  {
                    icon: 'pen',
                    label: 'Rename',
                    off: !several,
                    onPick: () => {
                      menu.close();
                      setNaming(true);
                    },
                  },
                  {
                    icon: 'close',
                    label: pad.text.trim() ? 'Remove (only when empty)' : 'Remove',
                    off: !several || Boolean(pad.text.trim()),
                    onPick: () => {
                      menu.close();
                      change((all) => all.filter((p) => p.id !== pad.id || p.text.trim()));
                    },
                  },
                ],
              },
            ]}
          />
        </Popover>
      )}
      <div className={`card scratch${several ? ' has-tabs' : ''}`}>
        {several && (
          <div className="pad-tabs" role="tablist" aria-label="Scratch pads" onKeyDown={arrows}>
            {pads.map((p) =>
              naming && p.id === pad.id ? (
                <Name key={p.id} pad={p} done={() => setNaming(false)} />
              ) : (
                <button
                  type="button"
                  key={p.id}
                  role="tab"
                  aria-selected={p.id === pad.id}
                  tabIndex={p.id === pad.id ? 0 : -1}
                  className={`pad-tab${p.id === pad.id ? ' is-on' : ''}`}
                  onClick={() => setChosen(p.id)}
                  onDoubleClick={() => setNaming(true)}
                >
                  {p.title}
                </button>
              ),
            )}
          </div>
        )}
        {/* Made anew when old notes came in: the pad may have a newer text then. */}
        <Words key={`${pad.id} ${opened}`} pad={pad} />
      </div>
    </section>
  );
}

function Words({ pad }: { pad: Pad }) {
  const [text, setText] = useKept(pad.text, (value) => put(pad.id, { text: value }));
  return (
    <textarea
      value={text}
      onChange={(e) => setText(e.target.value)}
      placeholder="Always here, on every visit"
      aria-label={pad.title}
    />
  );
}

function Name({ pad, done }: { pad: Pad; done: () => void }) {
  const [title, setTitle] = useState(pad.title);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);
  useLayer(done); // Escape leaves the name as it was
  const keep = () => {
    if (title.trim()) put(pad.id, { title: title.trim() });
    done();
  };
  return (
    <input
      className="pad-tab"
      ref={field}
      value={title}
      aria-label="Name of this scratch pad"
      onChange={(e) => setTitle(e.target.value)}
      onBlur={(e) => {
        if (!onlyWindowLeft(e)) keep();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) keep();
      }}
    />
  );
}
