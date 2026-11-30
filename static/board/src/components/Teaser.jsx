import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import * as api from '../api.js';
import { ago } from './Findings.jsx';
import { Icon } from './ui.jsx';
import CloseCheck from './CloseCheck.jsx';

const WHY = { reopened: 'overnight, after the reopen', stalled: 'while it sat quiet', manual: 'on request' };

/** The compact case file shown in the Jira issue panel, with a button that opens the full board. */
export default function Teaser({ caseData, onOpen }) {
  const s = caseData.stats;
  const lead = caseData.notes[0];
  const closed = caseData.closed;
  const [inv, setInv] = useState(null);
  useEffect(() => {
    api.getInvestigation(caseData.caseNumber).then((r) => setInv(r.investigation), () => {});
  }, [caseData.caseNumber]);
  const top = inv && inv.theories.find((t) => t.status !== 'ruled-out');

  return (
    <motion.div className="teaser" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
      <div className="teaser-tab">{caseData.caseNumber}</div>
      <div className="teaser-folder">
        {closed ? (
          <div className="teaser-block">
            <div className="teaser-row">
              <span className="mini-stamp"><Icon name="check" size={12} /> Case closed</span>
              <span className="subtlest">{closed.closedAt.slice(0, 10)}</span>
            </div>
            <p className="teaser-text">{closed.verdict}</p>
          </div>
        ) : top ? (
          <div className="teaser-block">
            <div className="teaser-row">
              <span className="teaser-label"><Icon name="sparkle" size={14} /> Argus investigated {WHY[inv.trigger] || ''}</span>
              <span className="subtlest">{ago(inv.finishedAt)}</span>
            </div>
            <p className="teaser-text strong">{top.text}</p>
            <div className="confidence" aria-label={`Confidence ${top.confidence} percent`}>
              <span className="confidence-bar"><span style={{ width: `${top.confidence}%` }} /></span>
              <span className="confidence-num">{top.confidence}%</span>
            </div>
            {inv.nextStep && <p className="teaser-next"><b>Next step:</b> {inv.nextStep.text}</p>}
          </div>
        ) : (
          <div className="teaser-block">
            <p className="teaser-text typed">{lead ? lead.clue : 'No obvious clues. Open the board and pull a thread.'}</p>
          </div>
        )}

        {!closed && <CloseCheck issueKey={caseData.caseNumber} done={caseData.victim.statusCategory === 'done'} />}

        <dl className="teaser-stats">
          <div><dt>Suspects</dt><dd>{s.suspects}</dd></div>
          <div><dt>Witnesses</dt><dd>{s.witnesses}</dd></div>
          <div><dt>Evidence</dt><dd>{s.evidence}</dd></div>
          <div><dt>Priors</dt><dd>{s.priors}</dd></div>
        </dl>

        <button className="btn btn-primary" onClick={onOpen}>
          {closed ? 'Reopen the file' : 'Open case file'}
        </button>
      </div>
    </motion.div>
  );
}
