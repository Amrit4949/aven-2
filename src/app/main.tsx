import { finishLeft } from './voice/recorder';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/controls.css';
import './styles/shell.css';
import './styles/note.css';
import './styles/pictures.css';
import './styles/drawing.css';
import './styles/note-view.css';
import './styles/home.css';
import './styles/tasks.css';
import './styles/safety.css';
import './styles/voice.css';
import './styles/video.css';
import './styles/bring.css';
import './styles/helper.css';
import './styles/print-dialog.css';
import { mendedLines } from '../shared/trouble';
import { App } from './App';
import { offerBack } from './back/run';
import { offerOld, placeWaiting } from './old/run';
import { Recover } from './recover/Recover';
import { agentNews, tellOnline, watchOwner } from './state/agent';
import { agent, useApp } from './state/app';
import { ask } from './state/ask';
import { applyLook, readLook } from './state/look';
import { asTrouble } from './state/trouble';
import { keepLetters } from './ui/hindiFields';

applyLook(readLook());
keepLetters();
window.aven.onFlush(() => Promise.resolve('saved')); // nothing can have been typed yet

const root = createRoot(document.getElementById('root') as HTMLElement);
root.render(<p className="starting">Opening your library…</p>);

// The library is opened, and checked if need be, before anything is asked of it.
const state = await ask('library.state').catch((e: unknown) => ({
  ok: false as const,
  why: asTrouble(e).why,
  copies: [],
}));

if (!state.ok) root.render(<Recover first={state} />);
else {
  watchOwner();
  agent.news = agentNews;
  await useApp.getState().start();
  root.render(<App />);
  // From now on an app's change may come through the window.
  void ask('agent.ready');
  void offerOld().then(offerBack).then(placeWaiting);
  void finishLeft();
  const { back, waiting, mended } = state;
  const news = [
    ...(mended ? ['The mending of your library is finished.', ...mendedLines(mended)] : []),
    ...(waiting ? ['Words that were not saved are still kept aside. Aven tries again at the next start.'] : []),
  ];
  if (news.length) useApp.getState().set({ news: news.join(' ') });
  if (back) {
    const where = back === 1 ? 'a note' : `${back} notes`;
    useApp.getState().set({ toast: { text: `Words that were not saved are back, in ${where} marked (rescued).` } });
  } else void tellOnline();
}
