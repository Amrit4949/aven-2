/* The strip at the foot of the window while a recording runs: it stays when another note is opened, and names the
   note it records for. It never takes the keys: whatever is typed goes on into the note. */

import { useState } from 'react';
import { useApp } from '../state/app';
import { Button, IconButton } from '../ui/controls';
import { useLayer } from '../ui/layers';
import { timeName } from '../../shared/text/timeName';
import { closeSaid, PERHAPS_SHUT, pause, resume, stop, throwAway, tryAgain, useVoice } from './recorder';

const keep = (e: React.MouseEvent) => e.preventDefault();

export function VoiceStrip() {
  const { phase, title, seconds, level, shut, said, waiting } = useVoice();
  const [asking, setAsking] = useState(false);
  const running = phase === 'recording' || phase === 'paused';
  // The question is about the recording that runs: it goes with it, however it ended.
  if (asking && !running) setAsking(false);
  if (phase === 'idle' && !said.length) return null;
  return (
    <div className="voice" onMouseDown={keep}>
      {said.map((line) => (
        <div className="voice-said" role="status" key={line}>
          <span>{line}</span>
          {waiting.length > 0 && <Button kind="secondary" label="Try again" onClick={() => void tryAgain()} />}
          <IconButton icon="close" label="Close" small onClick={() => closeSaid(line)} />
        </div>
      ))}
      {shut && (phase === 'recording' || phase === 'paused') && (
        <div className="voice-said" role="status">
          <span>{PERHAPS_SHUT}</span>
        </div>
      )}
      {phase !== 'idle' && (
        <div className="voice-strip" role="group" aria-label="Recording">
          <span className="voice-dot" data-paused={phase === 'paused' ? '' : undefined} />
          <span className="voice-time tnum">{timeName(seconds)}</span>
          <meter className="voice-level" min={0} max={1} value={level} aria-label="How loud" />
          <button
            type="button"
            className="voice-note"
            data-tip="Go to this note"
            onClick={() => useVoice.getState().noteId && useApp.getState().openNote(useVoice.getState().noteId!)}
          >
            {phase === 'paused' ? 'Paused, ' : phase === 'saving' ? 'Keeping, ' : ''}
            {title || 'Untitled'}
          </button>
          {asking ? (
            <Asking onNo={() => setAsking(false)} />
          ) : (
            <>
              <Button
                kind="secondary"
                label={phase === 'paused' ? 'Resume' : 'Pause'}
                disabled={!running}
                data-tip={phase === 'paused' ? undefined : 'Pause. The microphone stays on until you press Stop'}
                onClick={phase === 'paused' ? resume : pause}
              />
              <Button kind="secondary" label="Stop" disabled={!running} onClick={() => void stop()} />
              <Button kind="quiet" label="Throw away" disabled={!running} onClick={() => setAsking(true)} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Asked in the strip itself, so that the keys stay where they are. */
function Asking({ onNo }: { onNo: () => void }) {
  useLayer(onNo);
  return (
    <span className="voice-choices">
      <span className="voice-ask">Throw this recording away?</span>
      <Button kind="danger" label="Throw away" onClick={() => void throwAway()} />
      <Button kind="secondary" label="Keep recording" onClick={onNo} />
    </span>
  );
}
