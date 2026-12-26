/* Settings, AI helper: on or off, the key, the model, the language of answers, and what Google may do with what is
   sent. The key can be put in, changed and forgotten; it is never shown. */

import { useEffect, useState } from 'react';
import { aiSettings, CANNOT_LOCK, troubleWords, type KeyResult, type OldKeyResult } from '../../shared/ai';
import { useApp } from '../state/app';
import { ask } from '../state/ask';
import { useHelper } from '../state/helper';
import { Button, Segmented, Switch } from '../ui/controls';
import { ModelPick, modelName } from './ModelPick';
import { SettingRow } from './SettingRow';

const NAME = 'Use the helper';
const TERMS = 'https://ai.google.dev/gemini-api/terms';

/* What Google's terms said as a web search showed their words on 26 December 2026. The page itself could not be
   opened then, which the line below says. Change both together, only from the page as it reads. */
const MAY =
  'On a key without billing, Google may use what is sent, and the answers, to improve its products, and people there may read it: Google asks not to send anything private that way. With billing on, it is not used for that, and is kept for a limited time to catch misuse.';
const NOT_CHECKED = 'Not checked against the page itself: read Google’s terms before you rely on this.';

const RESULT: Record<Exclude<KeyResult | OldKeyResult, 'kept'>, string> = {
  bad: 'That does not look like a key: a key is one word, without spaces.',
  cannot: CANNOT_LOCK,
  none: 'The old Aven kept no key here.',
  open: 'The old Aven is open. Close it and try again.',
  unreadable: 'The old folder could not be read.',
};

export function AiGroup() {
  const { settings, setSetting, refresh } = useApp();
  const now = aiSettings(settings.ai);
  const { key, canKeep, look } = useHelper();
  const [looked, setLooked] = useState(false);
  const [oldHere, setOldHere] = useState(false);
  const [changing, setChanging] = useState(false);
  const [typed, setTyped] = useState('');
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState<string | null>(null);
  useEffect(() => {
    void look()
      .catch(() => undefined)
      .finally(() => setLooked(true));
    void ask('old.find').then(
      (f) => setOldHere(f.here),
      () => undefined,
    );
  }, [look]);

  const keyWork = async (work: () => Promise<KeyResult | OldKeyResult | void>, done: string) => {
    setBusy(true);
    setSaid('');
    setTried(null);
    try {
      const result = await work();
      setSaid(!result || result === 'kept' ? done : RESULT[result]);
      if (!result || result === 'kept') {
        setChanging(false);
        setTyped('');
      }
      // The old key may bring its model with it.
      await refresh();
      await look();
    } catch {
      setSaid('That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const tryIt = async () => {
    setBusy(true);
    setTried('Waiting for Google…');
    const answer = await ask('ai.ask', { id: crypto.randomUUID(), job: 'try' }).catch(() => ({
      ok: false as const,
      why: 'other' as const,
    }));
    setTried(answer.ok ? `It works. ${modelName(now.model)} answered: ${answer.text.trim()}` : troubleWords(answer));
    setBusy(false);
  };
  const field = changing || !key;

  return (
    <>
      <h3>The helper</h3>
      <p className="set-note">
        Beside a note it can explain, shorten, translate and correct words, make questions and read a slide, using
        Google’s Gemini with your own key. It sends nothing by itself. Switched off, or without a key, Aven shows
        nothing of it but this page.
      </p>
      <SettingRow name={NAME}>
        <Switch on={now.on} label={NAME} onToggle={(on) => setSetting('ai', { ...now, on })} />
      </SettingRow>
      <SettingRow
        name="Your key"
        note={
          !looked
            ? ''
            : key
              ? 'A key is kept, locked by this computer to you. Aven never shows it.'
              : canKeep
                ? 'No key yet. Make one in Google AI Studio and put it in here.'
                : CANNOT_LOCK
        }
      >
        {key && !changing && (
          <>
            <Button label="Change" disabled={busy} onClick={() => setChanging(true)} />
            <Button
              label="Forget"
              disabled={busy}
              onClick={() => void keyWork(() => ask('ai.forget'), 'The key was forgotten.')}
            />
          </>
        )}
      </SettingRow>
      {field && canKeep && looked && (
        <form
          className="key-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (typed.trim()) void keyWork(() => ask('ai.keep', typed), 'The key is kept.');
          }}
        >
          <div className="field">
            <input
              type="password"
              value={typed}
              autoComplete="off"
              aria-label="Key"
              placeholder="Paste your key here"
              onChange={(e) => setTyped(e.target.value)}
            />
          </div>
          <Button kind="primary" label="Keep key" type="submit" disabled={busy || !typed.trim()} />
          {changing && (
            <Button
              kind="quiet"
              label="Cancel"
              onClick={() => {
                setChanging(false);
                setTyped('');
              }}
            />
          )}
        </form>
      )}
      {field && canKeep && looked && oldHere && (
        <SettingRow
          name="The key of the old Aven"
          note="It is read from a copy of the old folder, which is removed at once. The old Aven stays as it is."
        >
          <Button
            label="Use the key of the old Aven"
            disabled={busy}
            onClick={() => void keyWork(() => ask('ai.old'), 'The key of the old Aven is kept here now.')}
          />
        </SettingRow>
      )}
      {said && (
        <p className="set-note" role="status">
          {said}
        </p>
      )}
      <h3>Answers</h3>
      <SettingRow
        name="Model"
        note={now.model ? `Chosen: ${modelName(now.model)}` : 'None chosen yet. The list comes from Google.'}
      >
        <ModelPick {...(key ? {} : { off: 'Put in a key first' })} />
      </SettingRow>
      <SettingRow name="Language of answers" note="Shorten and Correct keep the language of the words.">
        <Segmented
          label="Language of answers"
          value={now.language}
          options={[
            { id: 'same', label: 'As the text' },
            { id: 'english', label: 'English' },
            { id: 'hindi', label: 'Hindi' },
          ]}
          onPick={(language) => setSetting('ai', { ...now, language })}
        />
      </SettingRow>
      <SettingRow name="Try it" note="Sends a few words to Google, nothing from your notes.">
        <Button
          label="Try it"
          disabled={busy || !key || !now.model || !now.on}
          {...(!key || !now.model || !now.on
            ? { 'data-tip': !key ? 'Put in a key first' : !now.model ? 'Choose a model first' : 'Switch the helper on' }
            : {})}
          onClick={() => void tryIt()}
        />
      </SettingRow>
      {tried && (
        <p className="set-note" role="status">
          {tried}
        </p>
      )}
      <h3>What Google may do with what is sent</h3>
      <p className="set-note">{MAY}</p>
      <p className="set-note">{NOT_CHECKED}</p>
      <SettingRow name="Google’s terms" note="Opens Google’s page in your browser.">
        <Button label="Read at Google" onClick={() => window.open(TERMS)} />
      </SettingRow>
    </>
  );
}
