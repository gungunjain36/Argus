import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import * as api from '../api.js';
import { Icon, Lozenge, Spinner } from './ui.jsx';

/**
 * "Load a demo case": for someone trying Argus on a fresh site. Seeds a realistic incident into this project, as
 * them, step by step with progress, then opens it while Argus investigates it live.
 */
function DemoCase() {
  const [info, setInfo] = useState(null);
  const [space, setSpace] = useState('');
  const [run, setRun] = useState(null); // { step, total, label } while loading
  const [done, setDone] = useState(null); // { victim, investigating }
  const [error, setError] = useState(null);

  useEffect(() => {
    api.demoInfo().then(
      (i) => {
        setInfo(i);
        setSpace(i.spaces[0] ? i.spaces[0].key : '');
      },
      () => setInfo({ unavailable: true })
    );
  }, []);

  if (!info || info.unavailable) return null;
  const existing = done ? { key: done.victim } : info.existing;

  const load = async () => {
    setError(null);
    let index = 0;
    let state = {};
    setRun({ step: 0, total: info.plan.total, label: 'Checking the project' });
    try {
      for (;;) {
        const r = await api.demoStep(index, state, space || null);
        state = r.state;
        if (r.done) {
          setRun(null);
          setDone({ victim: r.victim, investigating: r.investigating });
          return;
        }
        index = r.next;
        setRun({ step: index, total: r.total, label: r.label });
      }
    } catch (e) {
      setRun(null);
      setError(e.message || String(e));
    }
  };

  if (existing) {
    return (
      <section className="demo-case is-ready" aria-label="Demo case">
        <Icon name="success" />
        <div className="demo-body">
          <div className="demo-title">
            {done ? 'The demo case is ready.' : 'The demo case is loaded in this project.'}{' '}
            {done && done.investigating && 'Argus is investigating it now.'}
          </div>
          <p className="subtle">
            {existing.key}{existing.summary ? `: ${existing.summary}` : ''}. Open it to {done && done.investigating ? 'watch Argus work' : 'see the board'}.
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => api.openBoardModal(existing.key)}>
          <Icon name="sparkle" size={14} /> Open the case
        </button>
      </section>
    );
  }

  return (
    <section className="demo-case" aria-label="Demo case">
      <Icon name="sparkle" />
      <div className="demo-body">
        <div className="demo-title">New to Argus? Load a demo case.</div>
        <p className="subtle">
          Adds a short, realistic payments incident to {info.project}: {info.plan.issues} issues
          {space ? ` and ${info.plan.pages} Confluence pages` : ''}, created as you. Then Argus investigates it while you watch.
        </p>
        {info.spaces.length > 0 && !run && (
          <label className="demo-space">
            <span>Confluence pages go in</span>
            <select className="select" value={space} onChange={(e) => setSpace(e.target.value)}>
              {info.spaces.map((s) => (
                <option key={s.key} value={s.key}>{s.name} ({s.key})</option>
              ))}
              <option value="">No pages, just issues</option>
            </select>
          </label>
        )}
        {run && (
          <div className="demo-progress" role="status" aria-live="polite">
            <div className="trail-progress" aria-hidden="true"><span style={{ width: `${(run.step / run.total) * 100}%` }} /></div>
            <span className="subtle">{run.label}… ({run.step + 1} of {run.total})</span>
          </div>
        )}
        {error && (
          <div className="section-message tone-danger" role="alert">
            <Icon name="warning" />
            <span>Couldn't load the demo: {error}</span>
          </div>
        )}
      </div>
      <button className="btn btn-primary" onClick={load} disabled={!!run}>
        {run ? <><Spinner size={14} /> Loading…</> : <><Icon name="play" size={14} /> Load the demo case</>}
      </button>
    </section>
  );
}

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

      <DemoCase />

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
