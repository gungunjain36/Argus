import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import * as api from '../api.js';

/** The Cold Case Archive: every closed case in the project, plus a way to open a new one. */
export default function Archive() {
  const [cases, setCases] = useState(null);
  const [error, setError] = useState(null);
  const [key, setKey] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    api.listArchive().then(setCases, (e) => setError(e.message || String(e)));
  }, []);

  const open = (e) => {
    e.preventDefault();
    const k = key.trim().toUpperCase();
    if (/^[A-Z][A-Z0-9_]+-\d+$/.test(k)) api.openBoardModal(k);
  };

  const scored = (cases || []).filter((c) => c.agent);
  const hits = scored.filter((c) => c.agent.hit).length;
  const shown = (cases || []).filter((c) => !q || `${c.key} ${c.title} ${c.verdict}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="archive">
      <header className="archive-head">
        <div>
          <h1>Cold Case Archive</h1>
          <p>Every case your team has cracked, so the next detective doesn't start from zero.</p>
          {scored.length > 0 && (
            <p className="archive-score">
              Argus called it <b>{hits} of {scored.length}</b> times it investigated before the team closed the case.
            </p>
          )}
        </div>
        <form className="open-case" onSubmit={open}>
          <label htmlFor="case-key">Open a case</label>
          <input id="case-key" placeholder="e.g. PAY-311" value={key} onChange={(e) => setKey(e.target.value)} />
          <button className="btn btn-red" type="submit">Open</button>
        </form>
      </header>

      <input className="archive-search" placeholder="Search verdicts…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search closed cases" />

      {error && <p className="sheet-error" role="alert">{error}</p>}
      {!cases && !error && <p className="loading-line">Pulling the files…</p>}
      {cases && shown.length === 0 && (
        <p className="empty">{cases.length ? 'No closed case matches that.' : 'No closed cases yet. Close one from any issue and it lands here.'}</p>
      )}

      <div className="folders">
        {shown.map((c, i) => (
          <motion.button
            key={c.key}
            className="folder"
            onClick={() => api.openBoardModal(c.key)}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
          >
            <span className="folder-tab">{c.key} · {c.closedAt.slice(0, 10)}</span>
            <span className="folder-body">
              <span className="folder-title">{c.title}</span>
              <span className="folder-verdict">{c.verdict}</span>
              {!!c.followUps?.length && <span className="folder-match">follow-ups: {c.followUps.join(', ')}</span>}
              {c.agent && (
                <span className={`folder-agent ${c.agent.hit ? 'hit' : 'miss'}`}>
                  {c.agent.hit ? `✓ Argus called it (theory ${c.agent.rank})` : '✗ Argus missed it'}
                </span>
              )}
            </span>
            <span className="folder-stamp" aria-hidden="true">Closed</span>
          </motion.button>
        ))}
      </div>
    </div>
  );
}
