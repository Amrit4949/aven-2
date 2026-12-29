/* Settings, About: the version, where the library is, the facts for help, and the licences of all that Aven is made of.
   The facts are numbers, versions and kinds only (main/about/facts.ts), and are shown before they are sent. */

import { useEffect, useState } from 'react';
import type { AboutState, Licence } from '../../shared/about';
import { couldNot } from '../../shared/trouble';
import { useApp } from '../state/app';
import { ask } from '../state/ask';
import { asTrouble } from '../state/trouble';
import { Button } from '../ui/controls';
import { SettingRow } from './SettingRow';

export function AboutGroup() {
  const set = useApp((s) => s.set);
  const [about, setAbout] = useState<AboutState | null>(null);
  const [licences, setLicences] = useState<Licence[] | null>(null);
  const [facts, setFacts] = useState('');
  useEffect(() => {
    void ask('about.state').then(setAbout);
    void ask('about.licences').then(setLicences);
  }, []);
  const copy = () =>
    void ask('about.copyFacts').then(
      (text) => {
        setFacts(text);
        set({ toast: { text: 'Copied. Read it before you send it.' } });
      },
      (e: unknown) => set({ toast: { text: couldNot(asTrouble(e).why) } }),
    );
  return (
    <>
      <h3>{about?.name ?? 'Aven'}</h3>
      <SettingRow name="Version" note={about?.version ?? ''}>
        <span />
      </SettingRow>
      <h3>Where your library is</h3>
      <SettingRow name="On this computer" note={about?.folder}>
        <Button label="Open folder" onClick={() => void ask('library.openFolder')} />
      </SettingRow>
      <h3>Help</h3>
      <SettingRow
        name="Facts for help"
        note="Numbers, versions and kinds only: no title, no word of a note, no name, no address, no key."
      >
        <Button label="Copy facts for help" onClick={copy} />
      </SettingRow>
      {facts && (
        <pre className="agent-lines" tabIndex={0} aria-label="The facts that were copied">
          {facts}
        </pre>
      )}
      <h3>Licences</h3>
      <p className="set-note">
        Aven is made with these. Electron brings the licences of Chromium and Node in the file LICENSES.chromium.html in
        Aven’s program folder. The icons were drawn for Aven.
      </p>
      {licences && !licences.length && <p className="set-note">The list is made when Aven is built.</p>}
      <div className="licences">
        {licences?.map((l) => (
          <details key={`${l.name} ${l.version}`}>
            <summary>
              <b>{l.name}</b> <span>{l.version}</span> <span>{l.license}</span>
            </summary>
            <pre className="agent-lines">{l.text}</pre>
          </details>
        ))}
      </div>
    </>
  );
}
