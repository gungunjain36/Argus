import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import Board from './components/Board.jsx';
import Teaser from './components/Teaser.jsx';
import Archive from './components/Archive.jsx';
import * as api from './api.js';

function useToast() {
  const [toast, setToast] = useState(null);
  const timer = useRef();
  const show = useCallback((text) => {
    clearTimeout(timer.current);
    setToast({ text, id: Date.now() });
    timer.current = setTimeout(() => setToast(null), 5200);
  }, []);
  return [toast, show, () => setToast(null)];
}

export default function App() {
  const [ctx, setCtx] = useState(null);
  const [caseData, setCaseData] = useState(null);
  const [error, setError] = useState(null);
  const [toast, showToast, hideToast] = useToast();

  useEffect(() => {
    api.getContext().then(setCtx, (e) => setError(e.message || String(e)));
  }, []);

  useEffect(() => {
    if (!ctx || ctx.mode === 'archive') return;
    setCaseData(null);
    api.openCase(ctx.issueKey).then(setCaseData, (e) => setError(e.message || String(e)));
  }, [ctx]);

  let body;
  if (error) body = <div className="state-msg" role="alert"><b>The trail went cold.</b> {error}</div>;
  else if (!ctx || (ctx.mode !== 'archive' && !caseData))
    body = <div className="state-msg loading"><span className="spinner-lamp" aria-hidden="true" />Pulling the file…</div>;
  else if (ctx.mode === 'archive') body = <Archive />;
  else if (ctx.mode === 'teaser') body = <Teaser caseData={caseData} onOpen={() => api.openBoardModal(ctx.issueKey)} />;
  else
    body = (
      <div className="case-app">
        <header className="topbar">
          <div className="topbar-title">
            <span className="brand">Case Files</span>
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
              className="toast"
              role="status"
              initial={{ y: 30, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 30, opacity: 0 }}
              onClick={hideToast}
            >
              {toast.text}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
