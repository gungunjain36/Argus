import { useState } from 'react';
import { motion } from 'framer-motion';

function suggestFollowUps(caseData) {
  const v = caseData.victim;
  const nodeTitle = (id) => (caseData.nodes.find((n) => n.id === id) || {}).title;
  const out = [];
  for (const t of caseData.theories) {
    const id = t.id.replace(/^theory-/, '');
    const f = t.focus[0] || '';
    if (id === 'deja-vu') out.push(`Verify the ${f.replace(/^prior-/, '')} fix still holds`);
    if (id === 'blocked') out.push(`Unblock ${f.replace(/^issue-/, '')} with its owner`);
    if (id === 'reopened') out.push(`Find the root cause behind the reopen of ${v.key}`);
    if (id === 'hot-potato') out.push(`Name a clear owner for ${v.components?.[0] || 'this area'}`);
    if (id === 'lone-expert') out.push(`Pair someone with ${nodeTitle(f) || 'the expert'} on ${v.components?.[0] || 'this area'}`);
    if (id === 'no-paper-trail') out.push(`Document the decision behind ${v.key} in Confluence`);
    if (id === 'cold') out.push(`Decide: revive or close ${v.key}`);
  }
  return out.slice(0, 3);
}

/** The verdict sheet. Calls onSubmit({verdict, followUps}); the parent plays the stamp. */
export default function CloseCase({ caseData, pinned, onCancel, onSubmit }) {
  const [verdict, setVerdict] = useState(pinned ? (pinned.because ? `${pinned.because} ${pinned.text}` : pinned.text) : '');
  const [followUps, setFollowUps] = useState(() => suggestFollowUps(caseData).map((text) => ({ text, on: true })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    if (!verdict.trim()) return setError('Write the verdict first. Even detectives need paperwork.');
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ verdict: verdict.trim(), followUps: followUps.filter((f) => f.on && f.text.trim()).map((f) => f.text.trim()) });
    } catch (err) {
      setError(err.message || String(err));
      setBusy(false);
    }
  };

  return (
    <div className="blanket" role="presentation" onClick={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <motion.form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="close-case-title"
        onSubmit={submit}
        initial={{ y: 16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
      >
        <div className="modal-head">
          <h2 id="close-case-title">Verdict · Case № {caseData.caseNumber}</h2>
          <span className="sheet-file">Form CF-1</span>
        </div>
        <div className="modal-body">
        <label className="field">
          <span>What happened? <i aria-hidden="true">*</i></span>
          <textarea
            value={verdict}
            onChange={(e) => setVerdict(e.target.value)}
            rows={3}
            autoFocus
            placeholder="The root cause, in a sentence or two."
          />
          <small className="field-help">Tip: pin a theory in the notebook to start from it.</small>
        </label>
        <fieldset className="field">
          <legend>Follow-ups to open in Jira</legend>
          {followUps.map((f, i) => (
            <div className="followup" key={i}>
              <input
                type="checkbox"
                checked={f.on}
                aria-label={`Open follow-up ${i + 1}`}
                onChange={(e) => setFollowUps((xs) => xs.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))}
              />
              <input
                type="text"
                value={f.text}
                aria-label={`Follow-up ${i + 1} summary`}
                onChange={(e) => setFollowUps((xs) => xs.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
              />
            </div>
          ))}
          {followUps.length < 5 && (
            <button type="button" className="btn btn-subtle btn-compact" onClick={() => setFollowUps((xs) => [...xs, { text: '', on: true }])}>
              + Add follow-up
            </button>
          )}
        </fieldset>
        <p className="field-help">Closing posts the verdict as a comment on {caseData.caseNumber}, opens the checked follow-ups, and files the case in the Cold Case Archive.</p>
        {error && <div className="section-message tone-danger" role="alert"><span>{error}</span></div>}
        </div>
        <div className="modal-foot">
          <button type="button" className="btn btn-subtle" onClick={onCancel} disabled={busy}>Not yet</button>
          <button type="submit" className="btn btn-danger" disabled={busy}>{busy ? 'Filing…' : 'Stamp it closed'}</button>
        </div>
      </motion.form>
    </div>
  );
}
