/* The online door in Settings: the owner's address, the apps that ask to be let in with their codes, what online apps
   may do, and an id and secret for an app that cannot register itself. A code or a secret is shown here and nowhere
   else. The names and addresses of apps are given by the apps and are shown as text only. */

import { useEffect, useState } from 'react';
import {
  saysWords,
  STARTED,
  type AgentState,
  type MadeClient,
  type WaitingApp,
  type WebDoor,
} from '../../shared/agent';
import { ask } from '../state/ask';
import { Button, Switch } from '../ui/controls';
import { SettingRow } from './SettingRow';

type Change = (state: AgentState) => void;
const CLOCK = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });

const copy = (text: string, done: () => void) => void navigator.clipboard.writeText(text).then(done);

export function OnlineDoor({ web, change }: { web: WebDoor; change: Change }) {
  return (
    <>
      <Address web={web} change={change} />
      <SettingRow name="Start with Windows" note="So that apps reach Aven after the laptop restarts.">
        <Switch
          on={web.startWithWindows}
          label="Start with Windows"
          onToggle={(on) => void ask('agent.startWithWindows', on).then(change)}
        />
      </SettingRow>
      <p className="set-note">
        While online, closing the window keeps Aven running, with its sign by the clock: Open Aven, Go offline, Quit.
        Until you press Go offline, Aven goes online again each time it starts. Apps reach it only while this laptop is
        on and on the internet.
      </p>
      <Waiting web={web} change={change} />
      <SettingRow
        name="Let online apps fetch pictures from web addresses"
        note="Aven then asks the address an app gives, and an address can carry words of a note. Off, an app sends the picture itself."
      >
        <Switch
          on={web.fetch}
          label="Let online apps fetch pictures from web addresses"
          onToggle={(on) => void ask('agent.fetch', on).then(change)}
        />
      </SettingRow>
      <Made web={web} change={change} />
    </>
  );
}

function Address({ web, change }: { web: WebDoor; change: Change }) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const go = (on: boolean) => {
    setBusy(true);
    setCopied(false);
    void ask('agent.go', on)
      .then(change)
      .finally(() => setBusy(false));
  };
  const note =
    web.status === 'online'
      ? 'Paste this address into the app.'
      : web.status === 'connecting'
        ? 'Going online…'
        : 'Not online. No app reaches Aven from outside this laptop.';
  return (
    <>
      <SettingRow name="Your address" note={note}>
        {web.status === 'online' ? (
          <>
            <Button
              icon="copy"
              label={copied ? 'Copied' : 'Copy address'}
              onClick={() => copy(web.address!, () => setCopied(true))}
            />
            <Button label="Go offline" onClick={() => go(false)} />
          </>
        ) : web.status === 'connecting' ? (
          <Button label="Go offline" onClick={() => go(false)} />
        ) : (
          <Button label="Go online" disabled={busy} onClick={() => go(true)} />
        )}
      </SettingRow>
      {web.status === 'online' && (
        <>
          <p className="agent-address">{web.address}</p>
          <p className="set-note">
            Gemini: Connectors, “+ Custom”, “Connect to an MCP server”. Claude: Settings, Connectors, “Add custom
            connector”. Then let the app in here.
          </p>
          <p className="set-note">
            Go offline closes the address and ends every app’s sign-in: each has to be let in again.
          </p>
        </>
      )}
      {web.trouble && (
        <p className="set-note" role="status">
          {web.trouble}{' '}
          {web.link && <Button kind="quiet" label="Open Tailscale’s page" onClick={() => void ask('agent.help')} />}
        </p>
      )}
    </>
  );
}

function Waiting({ web, change }: { web: WebDoor; change: Change }) {
  const [said, setSaid] = useState('');
  // A code that has run out is taken off the screen.
  useEffect(() => {
    if (!web.code) return;
    const timer = setTimeout(
      () => void ask('agent.state').then(change),
      Math.max(0, web.code.until - Date.now()) + 200,
    );
    return () => clearTimeout(timer);
  }, [web.code, change]);
  const show = (app: WaitingApp) => {
    setSaid('');
    void ask('agent.showCode', app.ref).then((got) => {
      setSaid(got.said ?? '');
      change(got.state);
    });
  };
  return (
    <>
      <h3>Waiting to be let in</h3>
      {web.waiting.length === 0 && (
        <p className="set-note">
          Nothing waits. When you add the address to an app, its page asks for a code, and the app shows up here.
        </p>
      )}
      {web.waiting.map((app) => {
        const code = web.code?.ref === app.ref ? web.code : null;
        return (
          <div className="agent-wait" key={app.ref}>
            <SettingRow name={`${app.mark} · ${app.name}`} note="Your yes goes to this site:">
              <Button label={code ? 'Show a new code' : 'Show its code'} onClick={() => show(app)} />
            </SettingRow>
            <p className="agent-site">{app.site}</p>
            <p className="agent-address">{app.address}</p>
            <p className={app.says.kind === 'foreign' ? 'set-note agent-careful' : 'set-note'}>{saysWords(app.says)}</p>
            {app.from && (
              <p className="set-note">
                It is described by the site {app.from}.
                {app.fetches && ` “Show its code” asks ${app.fetches} for that description.`}
              </p>
            )}
            {code && !code.dead && (
              <>
                <p className="agent-code">
                  {code.code.slice(0, 3)} {code.code.slice(3)}
                </p>
                <p className="set-note">
                  Type it, within two minutes, on the page that shows the mark {app.mark}. Do not tell it to anybody.{' '}
                  {STARTED}
                </p>
              </>
            )}
            {code?.dead && (
              <p className="set-note" role="status">
                That code was typed wrong five times and is dead. Show a new one if it was you.
              </p>
            )}
          </div>
        );
      })}
      {said && (
        <p className="set-note" role="status">
          {said}
        </p>
      )}
      {web.turnedAway && (
        <p className="set-note">
          At {CLOCK.format(web.turnedAway.at)} a request that came from the site {web.turnedAway.site} was turned away.
          Anybody can cause this. But if an app you are adding cannot sign in, this may be why: tell the review that
          name.
        </p>
      )}
    </>
  );
}

function Made({ web, change }: { web: WebDoor; change: Change }) {
  const [name, setName] = useState('');
  const [made, setMade] = useState<MadeClient | null>(null);
  const [copied, setCopied] = useState('');
  const make = async () => {
    const got = await ask('agent.makeClient', name);
    setMade(got);
    setName('');
    setCopied('');
    change(await ask('agent.state'));
  };
  return (
    <>
      <h3>An app that cannot register itself</h3>
      <p className="set-note">
        Gemini asks under “Additional settings” for an OAuth Client ID and Client secret. Left empty, an app registers
        itself. Otherwise make them here, for one app.
      </p>
      <form
        className="key-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) void make();
        }}
      >
        <div className="field">
          <input
            value={name}
            maxLength={40}
            aria-label="Name of the app"
            placeholder="Name of the app"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <Button label="Make an ID and secret" type="submit" disabled={!name.trim()} />
      </form>
      {made && (
        <div className="set-ask">
          <p>The secret is shown only now.</p>
          <p className="agent-address">{made.id}</p>
          <p className="agent-address">{made.secret}</p>
          <div>
            <Button
              icon="copy"
              label={copied === 'id' ? 'Copied' : 'Copy ID'}
              onClick={() => copy(made.id, () => setCopied('id'))}
            />
            <Button
              icon="copy"
              label={copied === 'secret' ? 'Copied' : 'Copy secret'}
              onClick={() => copy(made.secret, () => setCopied('secret'))}
            />
            <Button kind="quiet" label="Done" onClick={() => setMade(null)} />
          </div>
        </div>
      )}
      {web.made.map((m) => (
        <SettingRow key={m.id} name={m.name} note="An ID and secret made, not used yet.">
          <Button label="Remove" onClick={() => void ask('agent.removeClient', m.id).then(change)} />
        </SettingRow>
      ))}
    </>
  );
}
