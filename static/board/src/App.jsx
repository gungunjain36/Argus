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
  const show = useCallback((text, appearance) => {
    clearTimeout(timer.current);
    setFlag({ text, appearance: appearance || appearanceOf(text), id: Date.now() });
    timer.current = setTimeout(() => setFlag(null), 6000);
  }, []);
  return [flag, show, () => setFlag(null)];
}

const FLAG_ICON = { success: 'success', warning: 'warning', info: 'info' };

export default function App() {
  const [ctx, setCtx] = useState(null);
  const [caseData, setCaseData] = useState(null);
  const [error, setError] = useState(null);
  const [toast, showToast, hideToast] = useFlag();

  useEffect(() => {
    api.getContext().then(setCtx, (e) => setError(e.message || String(e)));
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
  else if (ctx.mode === 'archive') body = <Archive />;
  else if (ctx.mode === 'teaser') body = <Teaser caseData={caseData} onOpen={() => api.openBoardModal(ctx.issueKey)} />;
  else
    body = (
      <div className="case-app">
        <header className="topbar">
          <div className="topbar-title">
            <span className="brand"><img src="./icon.svg" alt="" width="20" height="20" /> Argus</span>
            <span className="topbar-sep" aria-hidden="true">/</span>
            <IssueTypeIcon type={caseData.victim.issueType} iconUrl={caseData.victim.issueTypeIcon} />
            <span className="topbar-case">№ {caseData.caseNumber}</span>
            <span className="topbar-victim">{caseData.victim.title}</span>
          </div>
          {ctx.mock && (
            <nav className="topbar-nav" aria-label="Preview views">
              <a href="?view=board">Board</a>
              <a href="?view=teaser">Issue panel</a>
              <a href="?view=archive">Archive</a>
            </nav>
          )}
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
              <span className="flag-text">{toast.text}</span>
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
