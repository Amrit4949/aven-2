/* Choosing the model from the list Google gives, which is asked for only by this press. No name is kept in Aven. */

import { useState } from 'react';
import { aiSettings, troubleWords, type AiModel } from '../../shared/ai';
import { useApp } from '../state/app';
import { ask } from '../state/ask';
import { Button } from '../ui/controls';
import { Popover, useMenu } from '../ui/layers';
import { Menu } from '../ui/Menu';

export function ModelPick({ onPicked, off }: { onPicked?: () => void; off?: string }) {
  const menu = useMenu();
  const { settings, setSetting } = useApp();
  const now = aiSettings(settings.ai);
  const [models, setModels] = useState<AiModel[] | null>(null);
  const [wrong, setWrong] = useState('');
  const [busy, setBusy] = useState(false);
  const open = async (button: Element) => {
    if (menu.anchor) return menu.close();
    setBusy(true);
    setWrong('');
    const list = await ask('ai.models').catch(() => ({ ok: false as const, why: 'other' as const }));
    setBusy(false);
    if (!list.ok) return setWrong(troubleWords(list));
    if (!list.models.length) return setWrong('Google listed no model that can answer.');
    setModels(list.models);
    menu.toggle({ currentTarget: button });
  };
  const gone = models && now.model && !models.some((m) => m.name === now.model);
  return (
    <>
      <Button
        label={busy ? 'Asking…' : 'Get the list from Google'}
        disabled={busy || Boolean(off)}
        {...(off ? { 'data-tip': off } : {})}
        onClick={(e) => void open(e.currentTarget)}
      />
      {menu.anchor && models && (
        <Popover at={menu.anchor} onClose={menu.close}>
          <Menu
            label="Models"
            className="model-menu"
            search="Find a model"
            sections={[
              {
                rows: models.map((m) => ({
                  id: m.name,
                  label: m.label,
                  hint: m.name.replace(/^models\//, ''),
                  on: m.name === now.model,
                  onPick: () => {
                    menu.close();
                    setSetting('ai', { ...now, model: m.name });
                    onPicked?.();
                  },
                })),
              },
            ]}
          />
        </Popover>
      )}
      {(wrong || gone) && (
        <p className="set-note" role="alert">
          {wrong || 'The chosen model is not in this list any more. Choose another one.'}
        </p>
      )}
    </>
  );
}

/** The chosen model as it is shown: without "models/". */
export const modelName = (model: string): string => model.replace(/^models\//, '');
