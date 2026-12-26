/* What Google may do with what is sent, with the button that says it was read. It stands in Settings, and in the
   helper's box until that button was pressed once: nothing of a note is sent before. */

import { aiSettings, GOOGLE_MAY, hasRead, NOT_CHECKED, TERMS, WORDING } from '../../shared/ai';
import { useApp } from '../state/app';
import { Button } from '../ui/controls';

export function GoogleMay() {
  const { settings, setSetting } = useApp();
  const now = aiSettings(settings.ai);
  return (
    <>
      <p className="set-note">{GOOGLE_MAY}</p>
      <p className="set-note">{NOT_CHECKED}</p>
      <div className="google-may">
        <Button label="Read at Google" onClick={() => window.open(TERMS)} />
        {hasRead(now) ? (
          <span className="set-note">You said that you have read this.</span>
        ) : (
          <Button label="I have read this" onClick={() => setSetting('ai', { ...now, read: WORDING })} />
        )}
      </div>
    </>
  );
}
