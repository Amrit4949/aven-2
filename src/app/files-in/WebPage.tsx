/* The box of "Bring in a web page". Nothing is fetched before "Show", and nothing is written before "Keep". */

import { useEffect } from 'react';
import { useApp } from '../state/app';
import { Button, IconButton } from '../ui/controls';
import { Popover, useLayer, useMenu } from '../ui/layers';
import { MovePicker } from '../ui/pickers';
import { useDialog } from '../ui/useDialog';
import { Preview } from './Preview';
import { useWeb } from './web';

export function WebPage() {
  const notebooks = useApp((s) => s.notebooks);
  const { address, preview, busy, fetched, says, into, type, setInto, read, keep, close } = useWeb();
  const box = useDialog();
  const menu = useMenu();
  useLayer(close);
  useEffect(() => {
    if (preview) box.current?.querySelector<HTMLElement>('.dialog-foot .btn-primary')?.focus();
  }, [preview, box]);
  const book = 'name' in into ? into.name : (notebooks.find((b) => b.id === into.id)?.name ?? 'Inbox');
  const off = busy !== null;
  return (
    <div className="scrim">
      <section
        ref={box}
        className="dialog bring web-box"
        role="dialog"
        aria-modal="true"
        aria-label="Bring in a web page"
      >
        <header className="dialog-head">
          <h2>Bring in a web page</h2>
          <IconButton icon="close" label="Close" keys="Esc" onClick={close} />
        </header>
        <div className="dialog-body">
          <form
            className="web-address"
            onSubmit={(e) => {
              e.preventDefault();
              void read();
            }}
          >
            <div className="field">
              <input
                data-first=""
                value={address}
                placeholder="https://…"
                aria-label="Address of the page"
                spellCheck={false}
                disabled={busy === 'keeping'}
                onChange={(e) => type(e.target.value)}
              />
            </div>
            <Button
              label="Show"
              type="submit"
              disabled={off || !address.trim()}
              {...(off || !address.trim()
                ? { 'data-tip': off ? 'Aven is busy with a page' : 'Type a web address first' }
                : {})}
            />
          </form>
          {busy === 'page' && <p role="status">Fetching the page…</p>}
          {says && <p role="alert">{says}</p>}
          {!busy && !says && !preview && (
            <p>Aven fetches the page you name, and nothing else. It is shown before anything is kept.</p>
          )}
          {preview && (
            <>
              <h3>{preview.title}</h3>
              <p className="web-from">{preview.url}</p>
              {preview.already && (
                <p role="status">You have kept this address before. Keeping it makes a second note.</p>
              )}
              {preview.little && (
                <p role="status">
                  Only a little of this page shows without its scripts. To get all of it, choose the words in your
                  browser and paste them into a note.
                </p>
              )}
              <Preview blocks={preview.blocks} />
              <p>
                {preview.pictures
                  ? `${preview.pictures === 1 ? 'Its picture is' : `Its ${preview.pictures} pictures are`} fetched when you keep it.`
                  : 'It has no pictures.'}
              </p>
              {busy === 'keeping' && (
                <p role="status" className="tnum">
                  Fetching pictures: {fetched.done} of {fetched.total}
                </p>
              )}
            </>
          )}
        </div>
        <footer className="dialog-foot">
          {preview && (
            <>
              <Button icon="notebook" label={book} aria-haspopup="menu" disabled={off} onClick={menu.toggle} />
              <span className="grow" />
            </>
          )}
          <Button kind="quiet" label="Cancel" disabled={busy === 'keeping'} onClick={close} />
          {preview && <Button kind="primary" label="Keep" disabled={off} onClick={() => void keep()} />}
        </footer>
        {menu.anchor && (
          <Popover at={menu.anchor} onClose={menu.close}>
            <MovePicker
              current={'id' in into ? into.id : null}
              onPick={(to) => {
                menu.close();
                setInto(to);
              }}
            />
          </Popover>
        )}
      </section>
    </div>
  );
}
