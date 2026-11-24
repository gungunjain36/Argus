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
    <div className="overlay" role="presentation" onClick={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <motion.form
        className="verdict-sheet"
        role="dialog"
        aria-label="Close the case"
        onSubmit={submit}
        initial={{ y: 60, rotate: -2, opacity: 0 }}
        animate={{ y: 0, rotate: -0.6, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 240, damping: 22 }}
      >
        <div className="sheet-head">
          <span>Verdict · Case № {caseData.caseNumber}</span>
          <span className="sheet-file">Form CF-1</span>
        </div>
        <label className="field">
          <span>What happened?</span>
          <textarea
            value={verdict}
            onChange={(e) => setVerdict(e.target.value)}
            rows={3}
            autoFocus
            placeholder="The root cause, in a sentence or two. (Tip: pin a theory in the notebook to start from it.)"
          />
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
            <button type="button" className="link-btn" onClick={() => setFollowUps((xs) => [...xs, { text: '', on: true }])}>
              + add a follow-up
            </button>
          )}
        </fieldset>
        <p className="sheet-note">Closing posts the verdict as a comment on {caseData.caseNumber} and files it in the Cold Case Archive.</p>
        {error && <p className="sheet-error" role="alert">{error}</p>}
        <div className="sheet-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>Not yet</button>
          <button type="submit" className="btn btn-red" disabled={busy}>{busy ? 'Filing…' : 'Stamp it closed'}</button>
        </div>
      </motion.form>
    </div>
  );
}
