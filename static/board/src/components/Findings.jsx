import { motion } from 'framer-motion';

const TRIGGER = { reopened: 'after it was reopened', stalled: 'because it went quiet', manual: 'on request' };
const MODE = { agent: null, 'agent+rules': 'partly from rules', rules: 'rules only, no AI model on this site' };

export function ago(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

/** What Argus on Watch found: summary, cited theories, next step, and the controls around them. */
export default function Findings({ inv, running, onRun, onFocus, focusId, onMark, pinnedId, onPin, onReplay, replaying, label, closed }) {
  if (!inv) {
    return (
      <section className="findings findings-empty">
        <h2>Argus on Watch</h2>
        {running ? (
          <p className="running"><span className="spinner-lamp" aria-hidden="true" /> Argus is investigating: reading the case, pulling threads…</p>
        ) : (
          <>
            <p className="empty">Argus investigates reopened and stalled issues on its own. This one hasn't been investigated yet.</p>
            <button className="btn btn-ink btn-sm" onClick={onRun}>Run Argus on this case</button>
          </>
        )}
      </section>
    );
  }

  const readSteps = inv.steps.filter((s) => s.tool !== 'submit_findings').length;
  return (
    <section className="findings">
      <div className="findings-head">
        <h2>Argus investigated</h2>
        <span className="findings-meta">
          {TRIGGER[inv.trigger] || inv.trigger} · {ago(inv.finishedAt)} · {readSteps} steps
          {MODE[inv.mode] ? ` · ${MODE[inv.mode]}` : ''}
        </span>
      </div>
      <p className="findings-summary">{inv.summary}</p>

      <ol className="theories agent-theories">
        {inv.theories.map((t) => (
          <motion.li
            key={t.id}
            layout
            className={`theory ${pinnedId === t.id ? 'is-pinned' : ''} ${t.status ? `is-${t.status}` : ''}`}
          >
            {t.status && <span className={`verdict-mark mark-${t.status}`}>{t.status === 'confirmed' ? 'Confirmed' : 'Ruled out'}</span>}
            <div className="theory-text">{t.text}</div>
            <div className="confidence" aria-label={`Confidence ${t.confidence} percent`}>
              <span style={{ width: `${t.confidence}%` }} />
              <em>{t.confidence}%</em>
            </div>
            <ul className="evidence-list">
              {t.evidence.map((e, i) => (
                <li key={i}>
                  <button className="ev-chip" onClick={() => onFocus(`${t.id}-${i}`, [e.card])} title="Show on the board">
                    {label(e.card)}
                  </button>
                  {e.quote && <q>{e.quote}</q>}
                </li>
              ))}
            </ul>
            <div className="theory-actions">
              <button className="link-btn" onClick={() => onFocus(t.id, t.evidence.map((e) => e.card))}>Show me</button>
              {!closed && (
                <>
                  <button className="link-btn" onClick={() => onMark(t.id, t.status === 'confirmed' ? null : 'confirmed')} aria-pressed={t.status === 'confirmed'}>
                    {t.status === 'confirmed' ? 'Undo' : 'Confirm'}
                  </button>
                  <button className="link-btn" onClick={() => onMark(t.id, t.status === 'ruled-out' ? null : 'ruled-out')} aria-pressed={t.status === 'ruled-out'}>
                    {t.status === 'ruled-out' ? 'Undo' : 'Rule out'}
                  </button>
                  <button className="link-btn" onClick={() => onPin(pinnedId === t.id ? null : t.id)} aria-pressed={pinnedId === t.id}>
                    {pinnedId === t.id ? '📌 Pinned' : 'Pin as verdict'}
                  </button>
                </>
              )}
            </div>
          </motion.li>
        ))}
      </ol>

      {inv.nextStep && (
        <div className="next-step">
          <span className="next-label">Next step</span>
          {inv.nextStep.text}
          {inv.nextStep.owner && (
            <button className="ev-chip" onClick={() => onFocus('next-owner', [inv.nextStep.owner])}>
              → {label(inv.nextStep.owner)}
            </button>
          )}
        </div>
      )}

      <div className="findings-actions">
        <button className="link-btn" onClick={onReplay} disabled={replaying}>
          {replaying ? 'Replaying…' : '▶ Replay the trail'}
        </button>
        {running ? (
          <span className="running-inline"><span className="spinner-lamp" aria-hidden="true" /> re-investigating…</span>
        ) : (
          !closed && <button className="link-btn" onClick={onRun}>Investigate again</button>
        )}
      </div>
    </section>
  );
}
