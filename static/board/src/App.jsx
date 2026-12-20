import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import Board from './components/Board.jsx';
import Teaser from './components/Teaser.jsx';
import Archive from './components/Archive.jsx';
import * as api from './api.js';
import { Icon, IssueTypeIcon, Spinner } from './components/ui.jsx';

/** Guess a flag's appearance from its text when the caller doesn't say. */
function appearanceOf(text) {
  if (/couldn't|can't|isn't|failed|error|not switched on|No more leads/i.test(text)) return 'warning';
  if (/^(Filed|Argus finished|Closed)/.test(text)) return 'success';
  return 'info';
}

/** Atlassian-style flags (the toasts Jira shows bottom-left). */
function useFlag() {
  const [flag, setFlag] = useState(null);
  const timer = useRef();
  // `action` is an optional { label, onClick } button, e.g. a link to where a setting is changed.
  const show = useCallback((text, appearance, action) => {
    clearTimeout(timer.current);
    setFlag({ text, appearance: appearance || appearanceOf(text), action: action || null, id: Date.now() });
    timer.current = setTimeout(() => setFlag(null), action ? 15000 : 6000);
  }, []);
  return [flag, show, () => setFlag(null)];
}

const FLAG_ICON = { success: 'success', warning: 'warning', info: 'info' };

/** Preview only: switch between the three places Argus appears in Jira. Uses the link's #part. */
function DemoNav() {
  return (
    <nav className="topbar-nav" aria-label="Preview views">
      <a href="#board">Board</a>
      <a href="#teaser">Issue panel</a>
      <a href="#archive">Archive</a>
      <a href="#board-fresh">Run Argus live</a>
    </nav>
  );
}

/**
 * Maximize / Restore and Minimize for the case file. The board owns full screen (it has to refit the view), so the
 * header talks to it through window events: 'argus:toggle-max' asks, 'argus:max-state' answers.
 */
function WindowControls({ inModal }) {
  const [maxed, setMaxed] = useState(false);
  useEffect(() => {
    const onState = (e) => setMaxed(!!e.detail);
    window.addEventListener('argus:max-state', onState);
    return () => window.removeEventListener('argus:max-state', onState);
  }, []);
  return (
    <div className="window-controls" role="group" aria-label="Case file window">
      <button
        className="btn btn-subtle btn-compact"
        onClick={() => window.dispatchEvent(new Event('argus:toggle-max'))}
        aria-pressed={maxed}
        title={maxed ? 'Restore the notebook beside the board (Esc)' : 'Give the board the whole screen'}
      >
        <Icon name={maxed ? 'minimize' : 'maximize'} size={14} /> {maxed ? 'Restore' : 'Maximize'}
      </button>
      {inModal && (
        <button className="btn btn-subtle btn-compact" onClick={() => api.closeCaseFile()} title="Close the case file and go back to the issue">
          <Icon name="close" size={14} /> Minimize
        </button>
      )}
    </div>
  );
}

export default function App() {
  const [ctx, setCtx] = useState(null);
  const [caseData, setCaseData] = useState(null);
  const [error, setError] = useState(null);
  const [toast, showToast, hideToast] = useFlag();

  useEffect(() => {
    api.getContext().then(setCtx, (e) => setError(e.message || String(e)));
    // In the preview, the #part picks the view; reload so mock state starts fresh for each view.
    const onHash = () => window.location.reload();
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!ctx || ctx.mode === 'archive') return;
    setCaseData(null);
    api.openCase(ctx.issueKey).then(setCaseData, (e) => setError(e.message || String(e)));
  }, [ctx]);

  let body;
  if (error)
    body = (
      <div className="state-msg" role="alert">
        <div className="section-message tone-danger">
          <Icon name="warning" />
          <div><div className="section-message-title">The trail went cold.</div>{error}</div>
        </div>
      </div>
    );
  else if (!ctx || (ctx.mode !== 'archive' && !caseData))
    body = <div className="state-msg loading"><Spinner size={24} label="Loading the case" /></div>;
  else if (ctx.mode === 'archive') body = <>{ctx.mock && <div className="demo-bar"><DemoNav /></div>}<Archive /></>;
  else if (ctx.mode === 'teaser')
    body = (
      <>
        {ctx.mock && <div className="demo-bar"><DemoNav /></div>}
        <div className="demo-panel"><Teaser caseData={caseData} onOpen={() => api.openBoardModal(ctx.issueKey)} /></div>
      </>
    );
  else
    body = (
      <div className="case-app">
        <header className="topbar">
          <div className="topbar-title">
            <span className="brand"><img src="./icon-small.svg" alt="" width="20" height="20" /> Argus</span>
            <span className="topbar-sep" aria-hidden="true">/</span>
            <IssueTypeIcon type={caseData.victim.issueType} iconUrl={caseData.victim.issueTypeIcon} />
            <span className="topbar-case">{caseData.caseNumber}</span>
            <span className="topbar-victim">{caseData.victim.title}</span>
          </div>
          <div className="topbar-right">
            <WindowControls inModal={!!ctx.inModal} />
            {ctx.mock && <DemoNav />}
          </div>
        </header>
        <Board caseData={caseData} onToast={showToast} />
      </div>
    );

  return (
    <MotionConfig reducedMotion="user">
      <div className={`app mode-${ctx ? ctx.mode : 'loading'}`}>
        {body}
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.id}
              className={`flag flag-${toast.appearance}`}
              role="status"
              initial={{ x: -24, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -24, opacity: 0 }}
            >
              <Icon name={FLAG_ICON[toast.appearance] || 'info'} className="flag-icon" />
              <span className="flag-text">
                {toast.text}
                {toast.action && (
                  <button className="btn btn-default btn-compact flag-action" onClick={() => { toast.action.onClick(); hideToast(); }}>
                    {toast.action.label}
                  </button>
                )}
              </span>
              <button className="btn btn-subtle btn-icon" onClick={hideToast} aria-label="Dismiss">
                <Icon name="close" size={14} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
