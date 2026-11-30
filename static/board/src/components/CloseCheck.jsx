import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import * as api from '../api.js';
import { Icon, Spinner } from './ui.jsx';

const KIND_ICON = { blocker: 'warning', subtasks: 'warning', reopened: 'refresh', warning: 'page' };

/**
 * "Before you close": does anything the team already knows argue against closing this issue?
 * Shown in the issue panel. Plain rules, run as the viewer, so it works everywhere and only uses what they can open.
 */
export default function CloseCheck({ issueKey, done }) {
  const [check, setCheck] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    api.closeCheck(issueKey).then(
      (c) => alive && setCheck(c),
      () => alive && setFailed(true)
    );
    return () => {
      alive = false;
    };
  }, [issueKey]);

  if (failed) return null;
  const title = done ? 'Argus checked this close' : 'Before you close';

  if (!check) {
    return (
      <div className="close-check is-loading">
        <Spinner size={14} /> <span className="subtle">Checking the team's memory before this closes…</span>
      </div>
    );
  }

  const c = check.checked || {};
  const scope = `Checked ${c.pages || 0} page${c.pages === 1 ? '' : 's'}, ${c.issues || 0} similar issue${c.issues === 1 ? '' : 's'} and ${c.archive || 0} closed case${c.archive === 1 ? '' : 's'}.`;

  if (check.verdict === 'clear') {
    return (
      <motion.div className="close-check is-clear" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <div className="close-check-head"><Icon name="success" size={16} /> {title}: nothing argues against it</div>
        <p className="subtlest">{scope}</p>
      </motion.div>
    );
  }

  return (
    <motion.div className="close-check is-caution" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
      <div className="close-check-head">
        <Icon name="warning" size={16} /> {title}: {check.risks.length} thing{check.risks.length === 1 ? '' : 's'} to check
      </div>
      <ul className="close-risks">
        {check.risks.map((r, i) => (
          <li key={i} className={`risk risk-${r.kind}`}>
            <Icon name={KIND_ICON[r.kind] || 'info'} size={14} />
            <div>
              {r.kind === 'warning' ? (
                <>
                  <q>{r.text}</q>
                  <div className="risk-source">
                    from{' '}
                    {r.source && r.source.url ? (
                      <button className="link-btn" onClick={() => api.openUrl(r.source.url)}>{r.source.title}</button>
                    ) : (
                      <span>{r.source ? r.source.title : 'the archive'}</span>
                    )}
                  </div>
                  {r.waitingOn && (
                    <div className="risk-waiting">
                      …and <b>{r.waitingOn.key}</b> {r.waitingOn.title} is still <b>{r.waitingOn.status || 'open'}</b>.
                    </div>
                  )}
                </>
              ) : (
                <span>{r.text}</span>
              )}
            </div>
          </li>
        ))}
      </ul>
      <p className="subtlest">{scope}</p>
    </motion.div>
  );
}
