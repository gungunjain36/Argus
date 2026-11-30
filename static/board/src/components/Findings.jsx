import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Icon, Lozenge, Spinner } from './ui.jsx';

const TRIGGER = { reopened: 'After a reopen', stalled: 'Gone quiet', manual: 'On request' };
// Why the findings came (partly) from rules. Older investigations have no `fallback`: they were rules-only
// only when there was no model at all.
const FALLBACK = {
  'no-model': 'No AI model on this site',
  'model-error': "The AI model didn't finish this time",
  checks: "The AI's theories didn't pass the evidence check",
};

/** The badge under "Argus investigated": null when the agent's own findings are shown. */
export function modeLabel(inv) {
  if (!inv || inv.mode === 'agent') return null;
  const why = FALLBACK[inv.fallback || (inv.mode === 'rules' ? 'no-model' : '')];
  if (inv.mode === 'agent+rules') return why ? `Partly from rules: ${why.charAt(0).toLowerCase()}${why.slice(1)}` : 'Partly from rules';
  return `Rules only: ${why ? why.charAt(0).toLowerCase() + why.slice(1) : 'no AI model on this site'}`;
}

export function ago(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

const NOW_DOING = {
  queued: 'Queued. Starting in a few seconds…',
  opening: 'Opening the case file…',
  thinking: 'Studying the board…',
  reading: 'Deciding what to read next…',
  checking: 'Checking every claim against the evidence…',
};

/** The run in flight, as a checklist that grows step by step. */
function LiveRun({ running }) {
  const steps = (running.steps || []).filter((st) => st.tool !== 'submit_findings');
  const checking = running.phase === 'checking';
  return (
    <div className="live-run" aria-live="polite">
      <div className="live-run-head">
        <Lozenge appearance="inprogress" bold>Investigating</Lozenge>
        <span className="live-run-count">{steps.length ? `${steps.length} step${steps.length === 1 ? '' : 's'}` : ''}</span>
      </div>
      <ol className="live-steps">
        <AnimatePresence initial={false}>
          {steps.map((st) => (
            <motion.li key={st.n} className={st.error ? 'is-wall' : ''} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}>
              <Icon name={st.error ? 'cross' : 'check'} size={14} className="tick" />
              <span>{st.note}</span>
            </motion.li>
          ))}
        </AnimatePresence>
        <li className="is-now">
          <Spinner size={14} />
          <span>{checking ? NOW_DOING.checking : NOW_DOING[running.phase || running.state] || NOW_DOING.reading}</span>
        </li>
      </ol>
      <p className="hint">Watch the board: Argus lights up each card as it reads it.</p>
    </div>
  );
}

/** The two things you usually do with a theory, with the rest one click away. */
function TheoryActions({ t, closed, pinned, onFocus, onMark, onPin }) {
  const [more, setMore] = useState(false);
  return (
    <div className="theory-actions">
      <button className="btn btn-subtle btn-compact" onClick={() => onFocus(t.id, t.evidence.map((e) => e.card))}>Show me</button>
      {!closed && (
        <button className={`btn btn-subtle btn-compact ${t.status === 'confirmed' ? 'is-on' : ''}`} onClick={() => onMark(t.id, t.status === 'confirmed' ? null : 'confirmed')} aria-pressed={t.status === 'confirmed'}>
          <Icon name="check" size={14} /> {t.status === 'confirmed' ? 'Undo' : 'Confirm'}
        </button>
      )}
      {!closed && !more && (
        <button className="btn btn-subtle btn-compact" onClick={() => setMore(true)} aria-expanded={false}>More…</button>
      )}
      {!closed && more && (
        <>
          <button className={`btn btn-subtle btn-compact ${t.status === 'ruled-out' ? 'is-on' : ''}`} onClick={() => onMark(t.id, t.status === 'ruled-out' ? null : 'ruled-out')} aria-pressed={t.status === 'ruled-out'}>
            <Icon name="cross" size={14} /> {t.status === 'ruled-out' ? 'Undo' : 'Rule out'}
          </button>
          <button className={`btn btn-subtle btn-compact ${pinned ? 'is-on' : ''}`} onClick={() => onPin(pinned ? null : t.id)} aria-pressed={pinned}>
            <Icon name="pin" size={14} /> {pinned ? 'Pinned' : 'Pin as verdict'}
          </button>
        </>
      )}
    </div>
  );
}

/** One theory: its claim and confidence up front; evidence, quotes and actions one click away. */
function Theory({ t, closed, pinned, focusId, label, onFocus, onMark, onPin }) {
  const [open, setOpen] = useState(false);
  return (
    <motion.li layout className={`theory ${pinned ? 'is-pinned' : ''} ${t.status ? `is-${t.status}` : ''} ${open ? 'is-open' : ''}`}>
      <span className="theory-rank" aria-hidden="true">{t.rank}</span>
      {t.status && (
        <Lozenge appearance={t.status === 'confirmed' ? 'success' : 'removed'} bold className="theory-status">
          {t.status === 'confirmed' ? 'Confirmed' : 'Ruled out'}
        </Lozenge>
      )}
      <div className="theory-text">{t.text}</div>
      <div className="theory-line">
        <div className="confidence" aria-label={`Confidence ${t.confidence} percent`}>
          <span className="confidence-bar"><span style={{ width: `${t.confidence}%` }} /></span>
          <span className="confidence-num">{t.confidence}%</span>
        </div>
        <button className="btn btn-subtle btn-compact theory-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? 'Hide' : `Evidence (${t.evidence.length})`}
        </button>
      </div>
      {open && (
        <>
          <ul className="evidence-list">
            {t.evidence.map((e, i) => (
              <li key={i}>
                {e.restricted ? (
                  <span className="ev-chip is-restricted" title="You don't have access to this">
                    <Icon name="lock" size={12} /> Restricted
                  </span>
                ) : (
                  <button className={`ev-chip ${focusId === `${t.id}-${i}` ? 'is-on' : ''}`} onClick={() => onFocus(`${t.id}-${i}`, [e.card])} title="Show on the board">
                    {label(e.card)}
                  </button>
                )}
                {e.quote && <q>{e.quote}</q>}
                {e.quoteRestricted && (
                  <q className="is-restricted">
                    <Icon name="lock" size={12} /> Quoted from something you can’t open
                  </q>
                )}
              </li>
            ))}
          </ul>
          <TheoryActions t={t} closed={closed} pinned={pinned} onFocus={onFocus} onMark={onMark} onPin={onPin} />
        </>
      )}
    </motion.li>
  );
}

/** What Argus on Watch found: summary, cited theories, next step, and the controls around them. */
export default function Findings({ inv, running, onRun, onFocus, focusId, onMark, pinnedId, onPin, onReplay, replaying, label, closed }) {
  if (!inv) {
    return (
      <section className="findings findings-empty">
        <div className="findings-head">
          <h3><Icon name="sparkle" /> Argus on Watch</h3>
        </div>
        {running ? (
          <LiveRun running={running} />
        ) : (
          <>
            <p className="empty">Argus investigates reopened and stalled issues on its own. It hasn't looked at this one yet.</p>
            <button className="btn btn-default" onClick={onRun}>
              <Icon name="sparkle" /> Run Argus on this case
            </button>
          </>
        )}
      </section>
    );
  }

  const readSteps = inv.steps.filter((s) => s.tool !== 'submit_findings').length;
  return (
    <section className="findings">
      <div className="findings-head">
        <h3><Icon name="sparkle" /> Argus investigated</h3>
        <span className="findings-meta">
          {TRIGGER[inv.trigger] || inv.trigger} · {ago(inv.finishedAt)} · {readSteps} steps
        </span>
      </div>
      {modeLabel(inv) && (
        <div className="findings-mode">
          <Lozenge appearance="moved">{modeLabel(inv)}</Lozenge>
          {inv.fallback === 'model-error' && !closed && !running && (
            <button className="btn btn-subtle btn-compact" onClick={onRun}>Try Argus again</button>
          )}
        </div>
      )}
      {running && <LiveRun running={running} />}
      <p className="findings-summary">{inv.summary}</p>
      {inv.redacted > 0 && (
        <div className="section-message tone-warning">
          <Icon name="lock" />
          <span>
            {inv.redacted} item{inv.redacted === 1 ? '' : 's'} Argus used {inv.redacted === 1 ? 'is' : 'are'} restricted for you, so {inv.redacted === 1 ? 'it is' : 'they are'} hidden here.
          </span>
        </div>
      )}

      <ol className="theories agent-theories">
        {inv.theories.map((t) => (
          <Theory key={t.id} t={t} closed={closed} pinned={pinnedId === t.id} focusId={focusId} label={label} onFocus={onFocus} onMark={onMark} onPin={onPin} />
        ))}
      </ol>

      {inv.nextStep && (
        <div className="section-message tone-information next-step">
          <Icon name="info" />
          <div>
            <div className="section-message-title">Next step</div>
            {inv.nextStep.text}
            {inv.nextStep.owner && (
              <div>
                <button className="ev-chip" onClick={() => onFocus('next-owner', [inv.nextStep.owner])}>
                  Owner: {label(inv.nextStep.owner)}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="findings-actions">
        <button className="btn btn-subtle btn-compact" onClick={onReplay} disabled={replaying}>
          <Icon name="play" size={14} /> {replaying ? 'Replaying…' : 'Replay the trail'}
        </button>
        {!running && !closed && (
          <button className="btn btn-subtle btn-compact" onClick={onRun}>
            <Icon name="refresh" size={14} /> Investigate again
          </button>
        )}
      </div>
    </section>
  );
}
