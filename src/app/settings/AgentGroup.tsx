/* Settings, AI apps: the two doors, each off until switched on; how an app on this computer gets Aven, and how one
   online is let in (`AgentOnline.tsx`); the apps that have come; and "What AI apps did", each change with its "Undo". The names of apps are given by the apps themselves
   and are shown as text only. */

import { useEffect, useState } from 'react';
import type { AgentApp, AgentChange, AgentState } from '../../shared/agent';
import { ClaudeApp, OtherApps } from './AgentApps';
import { OnlineDoor } from './AgentOnline';
import { useApp } from '../state/app';
import { ask } from '../state/ask';
import { Button, Switch } from '../ui/controls';
import { SettingRow } from './SettingRow';

const WHEN = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function AgentGroup() {
  const { set, openNote, touched } = useApp();
  const [state, setState] = useState<AgentState | null>(null);
  const [changes, setChanges] = useState<AgentChange[]>([]);
  const [more, setMore] = useState(false);
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  /** The change whose "Take back all since" waits for a second press. */
  const [since, setSince] = useState<string | null>(null);

  const show = (got: { changes: AgentChange[]; more: boolean }, from: number) => {
    setChanges((had) => (from ? [...had, ...got.changes] : got.changes));
    setMore(got.more);
  };
  const load = (from = 0) => ask('agent.log', from).then((got) => show(got, from));
  // Read anew when an app changes something while this is open.
  useEffect(() => {
    void ask('agent.state').then(setState);
    void ask('agent.log', 0).then((got) => show(got, 0));
  }, [touched]);

  const undo = async (change: AgentChange) => {
    setBusy(change.id);
    setSaid('');
    const got = await ask('agent.undo', change.id).catch(() => ({ ok: false, said: 'That did not work. Try again.' }));
    setSaid(got.ok ? `Taken back. ${got.said ?? ''}`.trim() : (got.said ?? 'That did not work.'));
    await load();
    await useApp.getState().refresh();
    setBusy(null);
  };
  const undoSince = async (change: AgentChange) => {
    setBusy(change.id);
    setSince(null);
    setSaid('');
    const got = await ask('agent.undoSince', change.id).catch(() => ({
      ok: false,
      said: 'That did not work. Try again.',
    }));
    setSaid(got.said ?? '');
    await load();
    await useApp.getState().refresh();
    setBusy(null);
  };
  const open = (noteId: string) => {
    set({ dialog: null });
    openNote(noteId);
  };
  if (!state) return null;

  return (
    <>
      <p className="set-note">
        Claude, Gemini and other AI apps can find, read, make, change and delete your notes. Before every change the
        note goes into its History, every change can be undone here, and nothing is deleted for good.
      </p>
      <p className="set-note">What an app reads goes to its company: Google for Gemini, Anthropic for Claude.</p>
      <SettingRow name="On this computer" note="Claude’s desktop app and other apps on this laptop.">
        <Switch
          on={state.here}
          label="On this computer"
          onToggle={(on) => void ask('agent.turn', 'here', on).then(setState)}
        />
      </SettingRow>
      <ClaudeApp on={state.here} />
      <OtherApps />
      <h3>Online</h3>
      <SettingRow name="Online" note="The Gemini app, and Claude on the web and the phone, while the laptop is on.">
        <Switch
          on={state.online}
          label="Online"
          onToggle={(on) => void ask('agent.turn', 'online', on).then(setState)}
        />
      </SettingRow>
      {state.online && <OnlineDoor web={state.web} change={setState} />}
      <h3>Apps that have come</h3>
      {state.apps.length === 0 && <p className="set-note">None yet.</p>}
      {state.apps.map((app) => (
        <AppRow key={app.id} app={app} change={setState} />
      ))}
      <h3>What AI apps did</h3>
      {said && (
        <p className="set-note" role="status">
          {said}
        </p>
      )}
      {changes.length === 0 && <p className="set-note">No changes yet.</p>}
      {changes.map((c) => (
        <div className="set-row agent-change" key={c.id}>
          <div>
            <b>
              {c.app}
              {c.online && ' (online)'}: {c.what}
            </b>
            <p>
              {WHEN.format(c.at)}
              {c.noteId && c.note !== null && (
                <>
                  {' · '}
                  <button type="button" className="agent-note" onClick={() => open(c.noteId!)}>
                    {c.note}
                  </button>
                </>
              )}
              {!c.undone && (
                <>
                  {' · '}
                  <button
                    type="button"
                    className="agent-note"
                    disabled={busy !== null}
                    onClick={() => (since === c.id ? void undoSince(c) : setSince(c.id))}
                  >
                    {since === c.id ? 'Yes, take them all back' : 'Take back all since'}
                  </button>
                </>
              )}
            </p>
          </div>
          <div className="set-control">
            {c.undone ? (
              <span className="agent-done">Taken back</span>
            ) : (
              <Button icon="undo" label="Undo" disabled={busy !== null} onClick={() => void undo(c)} />
            )}
          </div>
        </div>
      ))}
      {more && <Button kind="quiet" label="Show more" onClick={() => void load(changes.length)} />}
    </>
  );
}

function AppRow({ app, change }: { app: AgentApp; change: (s: AgentState) => void }) {
  const where = app.door === 'here' ? 'On this computer' : `Online${app.site ? `, let in for ${app.site}` : ''}`;
  const stopped =
    app.door === 'here'
      ? ' Stopped: too many notes were changed or made in an hour. No app on this computer gets in until you let it go on.'
      : ' Stopped: it changed or made too many notes in an hour.';
  const note = `${where}. Last came ${WHEN.format(app.lastAt)}.${app.stopped ? stopped : ''}`;
  return (
    <SettingRow name={app.name} note={note}>
      {app.stopped && <Button label="Let it go on" onClick={() => void ask('agent.letOn', app.id).then(change)} />}
      {app.door === 'online' && (
        <>
          <span>Only read</span>
          <Switch
            on={app.readOnly}
            label={`${app.name}: only read`}
            onToggle={(on) => void ask('agent.readOnly', app.id, on).then(change)}
          />
          <Button label="Disconnect" onClick={() => void ask('agent.disconnect', app.id).then(change)} />
        </>
      )}
    </SettingRow>
  );
}
