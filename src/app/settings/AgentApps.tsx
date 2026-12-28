/* How an app on this computer gets Aven: Claude's desktop app by one press, which puts the extension file into
   Downloads and opens it; other apps by the lines to add to their settings. */

import { useEffect, useState } from 'react';
import type { AgentAdded } from '../../shared/agent';
import { ask } from '../state/ask';
import { Button } from '../ui/controls';
import { SettingRow } from './SettingRow';

const GET = 'get Claude’s desktop app from claude.ai/download, install it, and press the button again';

function told(added: AgentAdded): string {
  if (!added.ok) return added.said ?? 'That did not work.';
  return added.opened
    ? `Put into Downloads as “${added.name}” and opened: Claude’s app asks you to install it. If nothing happens, ${GET}.`
    : `Put into Downloads as “${added.name}”, but nothing on this computer opens it: ${GET}.`;
}

export function ClaudeApp({ on }: { on: boolean }) {
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    setSaid('');
    const added = await ask('agent.add').catch(() => ({ ok: false, said: 'That did not work. Try again.' }));
    setSaid(told(added));
    setBusy(false);
  };
  return (
    <>
      <SettingRow name="Claude’s desktop app" note="Claude’s app asks you before it installs Aven.">
        <Button label="Add to Claude’s desktop app" disabled={busy} onClick={() => void add()} />
      </SettingRow>
      {said && (
        <p className="set-note" role="status">
          {said}
          {!on && ' Switch “On this computer” on too, or Claude is told that AI apps are off.'}
        </p>
      )}
      <p className="set-note">
        To take Aven out of Claude’s app again: in Claude’s app, open Settings, then Extensions, and remove Aven.
        Removing Aven from Windows leaves it there.
      </p>
    </>
  );
}

export function OtherApps() {
  const [lines, setLines] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    void ask('agent.other').then(setLines);
  }, []);
  const copy = () => void navigator.clipboard.writeText(lines).then(() => setCopied(true));
  return (
    <>
      <h3>Other apps</h3>
      <p className="set-note">
        An app that starts such a server itself, such as Gemini CLI, takes these lines in its settings. It needs Node on
        this computer.
      </p>
      <pre className="agent-lines">{lines}</pre>
      <Button icon="copy" label={copied ? 'Copied' : 'Copy these lines'} disabled={!lines} onClick={copy} />
    </>
  );
}
