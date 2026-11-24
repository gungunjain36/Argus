import { motion } from 'framer-motion';

/** The compact case file shown on a Jira issue, with a button that opens the full board. */
export default function Teaser({ caseData, onOpen }) {
  const s = caseData.stats;
  const lead = caseData.notes[0];
  const closed = caseData.closed;
  return (
    <motion.div className="teaser" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <div className="teaser-folder">
        <div className="teaser-tab">Case № {caseData.caseNumber}</div>
        <div className="teaser-body">
          {closed ? (
            <>
              <div className="teaser-closed">Case closed · {closed.closedAt.slice(0, 10)}</div>
              <p className="teaser-clue">{closed.verdict}</p>
            </>
          ) : (
            <p className="teaser-clue">{lead ? lead.clue : 'No obvious clues. Open the board and pull a thread.'}</p>
          )}
          <div className="teaser-stats">
            <span><b>{s.suspects}</b> suspects</span>
            <span><b>{s.witnesses}</b> witnesses</span>
            <span><b>{s.evidence}</b> evidence</span>
            <span><b>{s.priors}</b> priors</span>
          </div>
          <button className="btn btn-red" onClick={onOpen}>
            {closed ? 'Reopen the file' : 'Open case file'}
          </button>
        </div>
      </div>
    </motion.div>
  );
}
