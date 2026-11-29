import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import * as api from '../api.js';
import { Icon, Lozenge, Spinner } from './ui.jsx';

/** The Cold Case Archive (Jira project page): every closed case in the project, plus a way to open one. */
export default function Archive() {
  const [cases, setCases] = useState(null);
  const [error, setError] = useState(null);
  const [key, setKey] = useState('');
  const [keyError, setKeyError] = useState(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    api.listArchive().then(setCases, (e) => setError(e.message || String(e)));
  }, []);

  const open = (e) => {
    e.preventDefault();
    const k = key.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(k)) return setKeyError('Enter an issue key, like PAY-311.');
    setKeyError(null);
    api.openBoardModal(k);
  };

  const scored = (cases || []).filter((c) => c.agent);
  const hits = scored.filter((c) => c.agent.hit).length;
  const shown = (cases || []).filter((c) => !q || `${c.key} ${c.title} ${c.verdict}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="archive">
      <header className="archive-head">
        <div>
          <div className="eyebrow">Argus</div>
          <h1>Cold Case Archive</h1>
          <p className="subtle">Every case your team has cracked, so the next detective doesn't start from zero.</p>
        </div>
        <form className="open-case" onSubmit={open} noValidate>
          <label htmlFor="case-key">Open a case</label>
          <div className="input-row">
            <input
              id="case-key"
              className="textfield"
              placeholder="e.g. PAY-311"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              aria-invalid={!!keyError}
              aria-describedby={keyError ? 'case-key-error' : undefined}
            />
            <button className="btn btn-primary" type="submit">Open</button>
          </div>
          {keyError && <small id="case-key-error" className="field-error">{keyError}</small>}
        </form>
      </header>

      {scored.length > 0 && (
        <div className="metrics">
          <div className="metric">
            <span className="metric-value">{Math.round((hits / scored.length) * 100)}%</span>
            <span className="metric-label">Argus hit rate</span>
          </div>
          <div className="metric">
            <span className="metric-value">{hits} of {scored.length}</span>
            <span className="metric-label">Cases Argus called before the team closed them</span>
          </div>
          <div className="metric">
            <span className="metric-value">{(cases || []).length}</span>
            <span className="metric-label">Cases on file</span>
          </div>
        </div>
      )}

      <div className="search">
        <Icon name="search" />
        <input className="textfield" placeholder="Search verdicts…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search closed cases" />
      </div>

      {error && <div className="section-message tone-danger" role="alert"><Icon name="warning" /><span>{error}</span></div>}
      {!cases && !error && <div className="state-msg"><Spinner size={24} label="Pulling the files" /></div>}
      {cases && shown.length === 0 && (
        <p className="empty">{cases.length ? 'No closed case matches that.' : 'No closed cases yet. Close one from any issue and it appears here.'}</p>
      )}

      <div className="case-grid">
        {shown.map((c, i) => (
          <motion.button
            key={c.key}
            className="case-card"
            onClick={() => api.openBoardModal(c.key)}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.03 }}
          >
            <span className="case-card-tab">{c.key} · {c.closedAt.slice(0, 10)}</span>
            <span className="case-card-title">{c.title}</span>
            <span className="case-card-verdict">{c.verdict}</span>
            <span className="case-card-foot">
              {c.agent && (
                <Lozenge appearance={c.agent.hit ? 'success' : 'default'}>
                  {c.agent.hit ? `✓ Argus called it · theory ${c.agent.rank}` : '✗ Argus missed it'}
                </Lozenge>
              )}
              {!!c.followUps?.length && <span className="subtlest">Follow-ups: {c.followUps.join(', ')}</span>}
            </span>
            <span className="folder-stamp" aria-hidden="true"><Icon name="check" size={12} /> Closed</span>
          </motion.button>
        ))}
      </div>
    </div>
  );
}
