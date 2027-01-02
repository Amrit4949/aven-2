/* The box that asks for a link's address. Opened by the link button or its keys. */

import { getMarkRange, posToDOMRect, type Editor } from '@tiptap/core';
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Ask } from '../../editor/commands/registry';
import { openWeb } from '../../editor/plugins/webLinks';
import { opens } from '../../shared/text/webTip';
import { Button } from '../ui/controls';
import { Popover, type Anchor } from '../ui/layers';

/** What a person types as an address, made into a real one; null when it cannot be one. */
export function addressOf(typed: string): string | null {
  const s = typed.trim();
  if (/^mailto:\S+@\S+$/i.test(s) || /^https?:\/\/\S+$/i.test(s)) return s;
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(s)) return `mailto:${s}`;
  return /^[^\s:/]+\.[^\s:]{2,}$/.test(s) ? `https://${s}` : null;
}

export function LinkBox({ editor }: { editor: Editor }) {
  const [at, setAt] = useState<{ anchor: Anchor; from: number; to: number; now: string } | null>(null);
  const [typed, setTyped] = useState('');
  useEffect(() => {
    const el = editor.view.dom;
    const ask = (e: Event) => {
      if ((e as CustomEvent<Ask>).detail !== 'link') return;
      const { selection, schema } = editor.state;
      const link = selection.$from.marks().find((m) => m.type.name === 'link');
      const whole = link && selection.empty ? getMarkRange(selection.$from, schema.marks.link!, link.attrs) : undefined;
      const { from, to } = whole ?? selection;
      const now = (editor.getAttributes('link').href as string | undefined) ?? '';
      // At once: the box must have the caret before the next key, which would else write over the chosen words.
      flushSync(() => {
        setTyped(now);
        setAt({ anchor: { getBoundingClientRect: () => posToDOMRect(editor.view, from, to) }, from, to, now });
      });
    };
    el.addEventListener('note-ask', ask);
    return () => el.removeEventListener('note-ask', ask);
  }, [editor]);
  if (!at) return null;
  const close = () => {
    setAt(null);
    editor.view.focus();
  };
  const href = addressOf(typed);
  const apply = (value: string | null) => {
    const chain = editor.chain().setTextSelection({ from: at.from, to: at.to });
    if (!value) chain.unsetLink().run();
    else if (at.from === at.to)
      chain
        .insertContent({ type: 'text', text: typed.trim(), marks: [{ type: 'link', attrs: { href: value } }] })
        .run();
    else chain.setLink({ href: value }).run();
    close();
  };
  return (
    <Popover at={at.anchor} onClose={close}>
      <form
        className="box link-box"
        onSubmit={(e) => {
          e.preventDefault();
          if (href) apply(href);
        }}
      >
        <div className="field">
          <input
            ref={(el) => el?.focus()}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Type or paste a web address"
            aria-label="Web address"
          />
        </div>
        <Button
          kind="primary"
          label={at.now ? 'Change' : 'Add link'}
          type="submit"
          disabled={!href}
          {...(href ? {} : { 'data-tip': 'Type a web address first' })}
        />
        {at.now && (
          <Button
            kind="quiet"
            label="Open"
            disabled={!opens(at.now)}
            {...(opens(at.now) ? {} : { 'data-tip': 'This address cannot be opened' })}
            onClick={() => {
              openWeb(at.now);
              close();
            }}
          />
        )}
        {at.now && <Button kind="quiet" label="Remove" onClick={() => apply(null)} />}
      </form>
    </Popover>
  );
}
