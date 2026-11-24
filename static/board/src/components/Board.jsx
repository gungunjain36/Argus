import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow, ReactFlowProvider, useNodesState, useEdgesState, useReactFlow, useNodesInitialized, Controls,
} from '@xyflow/react';
import { AnimatePresence, motion, useAnimationControls } from 'framer-motion';
import { nodeTypes } from './cards.jsx';
import { edgeTypes } from './StringEdge.jsx';
import Notebook from './Notebook.jsx';
import LeadDrawer from './LeadDrawer.jsx';
import CloseCase from './CloseCase.jsx';
import Findings from './Findings.jsx';
import { layoutCase, layoutLead, rotationFor } from '../layout.js';
import * as api from '../api.js';

const LEGEND = [
  ['suspect', 'Suspects'],
  ['witness', 'Witnesses'],
  ['evidence', 'Evidence'],
  ['prior', 'Priors'],
];

function toFlowNode({ node, x, y, order }, baseDelay = 0.15) {
  return {
    id: node.id,
    type: node.kind,
    position: { x, y },
    data: { node, rot: node.kind === 'victim' ? -1.2 : rotationFor(node.id), delay: baseDelay + order * 0.07 },
  };
}

/** The same person, issue or document, whatever card id it arrived with. */
function identity(n) {
  return n.accountId ? `p:${n.accountId}` : n.key ? `k:${n.key}` : n.url ? `u:${n.url}` : `t:${n.kind}:${n.title}`;
}

function toFlowEdge(e, delay) {
  return { id: e.id, source: e.source, target: e.target, type: 'string', data: { relation: e.relation, delay } };
}

function BoardInner({ caseData, onToast }) {
  const flow = useReactFlow();
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [focus, setFocus] = useState(null); // { id, ids: Set }
  const [hoverId, setHoverId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [following, setFollowing] = useState(null);
  const [followed, setFollowed] = useState(() => new Set());
  const [extraNotes, setExtraNotes] = useState([]);
  const [pinnedId, setPinnedId] = useState(null);
  const [closing, setClosing] = useState(false);
  const [closed, setClosed] = useState(caseData.closed || null);
  const [stamp, setStamp] = useState(false);
  const [inv, setInv] = useState(null);
  const [running, setRunning] = useState(null);
  const [trail, setTrail] = useState(null); // { step, total, note, thought }
  const trailTimer = useRef([]);
  const merged = useRef(null);
  const shake = useAnimationControls();

  // Argus on Watch: load the latest investigation, and poll while one is running.
  useEffect(() => {
    let alive = true;
    let timer;
    const load = async () => {
      try {
        const res = await api.getInvestigation(caseData.caseNumber);
        if (!alive) return;
        setInv(res.investigation);
        setRunning(res.running);
        if (res.running) timer = setTimeout(load, 3000);
      } catch (e) {
        if (alive) setRunning(null);
      }
    };
    load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [caseData.caseNumber, running && running.at]);

  // Pin the case to the board.
  useEffect(() => {
    const placed = layoutCase(caseData.nodes);
    setNodes(placed.map((p) => toFlowNode(p)));
    setEdges(caseData.edges.map((e, i) => toFlowEdge(e, 0.5 + i * 0.06)));
  }, [caseData, setNodes, setEdges]);

  // Frame the whole board once every card has been measured.
  const initialized = useNodesInitialized();
  const framed = useRef(false);
  useEffect(() => {
    if (initialized && !framed.current) {
      framed.current = true;
      flow.fitView({ padding: 0.08, duration: 500 });
    }
  }, [initialized, flow]);

  // Pin the cards the agent found, fanned out from the card it found them through.
  useEffect(() => {
    if (!inv || merged.current === inv.finishedAt || !nodes.length) return;
    merged.current = inv.finishedAt;
    setNodes((ns) => {
      const have = new Set(ns.map((n) => n.id));
      const fresh = (inv.addedNodes || []).filter((n) => !have.has(n.id));
      const bySource = new Map();
      for (const n of fresh) {
        const e = (inv.addedEdges || []).find((x) => x.target === n.id);
        const src = (e && e.source) || 'victim';
        if (!bySource.has(src)) bySource.set(src, []);
        bySource.get(src).push(n);
      }
      const add = [];
      for (const [src, group] of bySource) {
        const from = ns.find((n) => n.id === src) || ns.find((n) => n.id === 'victim');
        const around = [...ns, ...add].map((x) => ({ node: x.data.node, x: x.position.x, y: x.position.y }));
        add.push(...layoutLead(from.position, group, around).map((p) => toFlowNode(p, 0.6)));
      }
      return [...ns, ...add.map((n) => ({ ...n, data: { ...n.data, agent: true } }))];
    });
    setEdges((es) => {
      const have = new Set(es.map((e) => e.id));
      return [...es, ...(inv.addedEdges || []).filter((e) => !have.has(e.id)).map((e, i) => toFlowEdge(e, 0.9 + i * 0.08))];
    });
    setFollowed((s) => {
      const next = new Set(s);
      for (const st of inv.steps) if (st.tool === 'follow_lead' && st.cards[0]) next.add(st.cards[0]);
      return next;
    });
    // re-frame so the agent's new cards are on screen
    setTimeout(() => flow.fitView({ padding: 0.12, duration: 600 }), 450);
  }, [inv, nodes.length, setNodes, setEdges, flow]);

  const focusIds = focus ? focus.ids : null;
  const allNodes = useMemo(() => nodes.map((n) => n.data.node), [nodes]);
  const selected = allNodes.find((n) => n.id === selectedId) || null;

  const displayNodes = useMemo(
    () =>
      nodes.map((n) => ({
        ...n,
        data: {
          ...n.data,
          dimmed: !!focusIds && !focusIds.has(n.id) && n.id !== 'victim',
          focused: !!focusIds && focusIds.has(n.id),
          selected: n.id === selectedId,
          followed: followed.has(n.id),
          agent: !!n.data.agent,
          closed: n.id === 'victim' && !!closed,
        },
      })),
    [nodes, focusIds, selectedId, followed, closed]
  );

  const displayEdges = useMemo(
    () =>
      edges.map((e) => {
        const lit = (focusIds && (focusIds.has(e.target) || focusIds.has(e.source))) || hoverId === e.target || hoverId === e.source || selectedId === e.target;
        return { ...e, data: { ...e.data, focused: !!lit, dimmed: !!focusIds && !lit } };
      }),
    [edges, focusIds, hoverId, selectedId]
  );

  const doFocus = useCallback(
    (id, ids) => {
      if (!id) return setFocus(null);
      const set = new Set(ids);
      setFocus({ id, ids: set });
      const targets = nodes.filter((n) => set.has(n.id));
      if (targets.length) flow.fitView({ nodes: [...targets, { id: 'victim' }], padding: 0.35, duration: 700 });
    },
    [nodes, flow]
  );

  const ask = useCallback(
    async (prompt) => {
      const res = await api.askDetective(prompt);
      if (res === 'mock') onToast(`In Jira, this opens Rovo chat with the Detective: “${prompt}”`);
      else if (res === false) onToast("Rovo isn't switched on for this site, so the Detective can't talk yet. The clues and theories in the notebook still work.");
    },
    [onToast]
  );

  const askGeneral = () =>
    ask(`Investigate case ${caseData.caseNumber}. Gather the evidence with your tools, then give me your top theory and the single next step.`);

  const askAbout = (n) =>
    ask(`In case ${caseData.caseNumber}, what about "${n.title}"${n.key && n.kind !== 'victim' ? ` (${n.key})` : ''}? How is it connected, and does it matter?`);

  const follow = async (n) => {
    setFollowing(n.id);
    try {
      const lead = await api.followLead(n.key, n.id);
      const from = nodes.find((x) => x.id === n.id);
      // Someone or something already on the board gets a new string, not a duplicate card.
      const existingByIdentity = new Map(nodes.map((x) => [identity(x.data.node), x.id]));
      const fresh = [];
      const reconnect = [];
      for (const x of lead.nodes) {
        const match = existingByIdentity.get(identity(x));
        if (match) {
          if (match !== n.id) reconnect.push({ id: x.id, existing: match });
        } else fresh.push(x);
      }
      const relationOf = (id) => (lead.edges.find((e) => e.target === id) || {}).relation;
      const newEdges = [
        ...lead.edges.filter((e) => fresh.some((f) => f.id === e.target)),
        ...reconnect.map((r) => ({ id: `${n.id}->${r.existing}`, source: n.id, target: r.existing, relation: relationOf(r.id) })),
      ].filter((e) => !edges.some((x) => x.id === e.id));
      const placed = layoutLead(from.position, fresh, nodes.map((x) => ({ node: x.data.node, x: x.position.x, y: x.position.y })));
      setNodes((ns) => [...ns, ...placed.map((p) => toFlowNode(p, 0.05))]);
      setEdges((es) => [...es, ...newEdges.map((e, i) => toFlowEdge(e, 0.25 + i * 0.08))]);
      setFollowed((s) => new Set(s).add(n.id));
      setExtraNotes((xs) => [...lead.notes.map((note) => ({ ...note, id: `${n.key}-${note.id}`, clue: `${n.key}: ${note.clue}`, focus: [n.id] })), ...xs]);
      const frame = [n.id, ...fresh.map((f) => f.id), ...reconnect.map((r) => r.existing)];
      setTimeout(() => flow.fitView({ nodes: frame.map((id) => ({ id })), padding: 0.25, maxZoom: 0.95, duration: 700 }), 120);
      if (!fresh.length && !reconnect.length) onToast(`${n.key} has no new leads. Dead end.`);
      else if (reconnect.length) onToast(`New string: ${reconnect.length} lead${reconnect.length > 1 ? 's' : ''} from ${n.key} connect${reconnect.length > 1 ? '' : 's'} back to cards already on the board.`);
    } catch (e) {
      onToast(e.message || String(e));
    } finally {
      setFollowing(null);
    }
  };

  const stopTrail = useCallback(() => {
    trailTimer.current.forEach(clearTimeout);
    trailTimer.current = [];
    setTrail(null);
  }, []);

  /** Lights up, one by one, the cards the agent looked at, in the order it looked at them. */
  const replay = () => {
    if (!inv) return;
    stopTrail();
    setSelectedId(null);
    const steps = inv.steps.filter((s) => s.tool !== 'submit_findings');
    const DWELL = 2600;
    steps.forEach((s, i) => {
      trailTimer.current.push(
        setTimeout(() => {
          setTrail({ step: i + 1, total: steps.length, note: s.note, thought: s.thought });
          const ids = s.cards.length ? s.cards : ['victim'];
          setFocus({ id: `trail-${i}`, ids: new Set(ids) });
          flow.fitView({ nodes: [...ids, 'victim'].map((id) => ({ id })), padding: 0.35, maxZoom: 1, duration: 700 });
        }, i * DWELL)
      );
    });
    trailTimer.current.push(
      setTimeout(() => {
        const top = inv.theories[0];
        setTrail({ step: steps.length, total: steps.length, note: 'Conclusion', thought: top ? top.text : inv.summary });
        if (top) doFocus(top.id, top.evidence.map((e) => e.card));
      }, steps.length * DWELL)
    );
    trailTimer.current.push(setTimeout(() => setTrail(null), steps.length * DWELL + 4200));
  };

  useEffect(() => stopTrail, [stopTrail]);

  const runArgus = async () => {
    try {
      await api.startInvestigation(caseData.caseNumber);
      setRunning({ state: 'queued', trigger: 'manual', at: new Date().toISOString() });
      onToast('Argus is on it. Findings land in the notebook in about a minute.');
    } catch (e) {
      onToast(e.message || String(e));
    }
  };

  const mark = async (theoryId, status) => {
    try {
      const updated = await api.markTheory(caseData.caseNumber, theoryId, status);
      setInv(updated);
    } catch (e) {
      onToast(e.message || String(e));
    }
  };

  const labelOf = (id) => {
    const n = allNodes.find((x) => x.id === id) || (inv && (inv.addedNodes || []).find((x) => x.id === id));
    if (!n) return id;
    if (n.kind === 'victim') return n.key;
    return n.key || (n.title.length > 34 ? `${n.title.slice(0, 32)}…` : n.title);
  };

  const submitClose = async ({ verdict, followUps }) => {
    const record = await api.closeCase({
      issueKey: caseData.caseNumber,
      verdict,
      followUps,
      agentTheoryId: pinned && inv && inv.theories.some((t) => t.id === pinned.id) ? pinned.id : null,
    });
    setClosing(false);
    setClosed(record);
    setFocus(null);
    setSelectedId(null);
    setStamp(true);
    shake.start({ x: [0, -7, 6, -4, 3, 0], transition: { duration: 0.45, delay: 0.32 } });
    setTimeout(() => setStamp(false), 2600);
    const called = record.agent ? (record.agent.hit ? ` Argus called it (theory ${record.agent.rank}).` : ' Argus missed this one.') : '';
    onToast((record.followUps?.length ? `Filed. Follow-ups opened: ${record.followUps.join(', ')}.` : 'Filed in the Cold Case Archive.') + called);
  };

  const counts = Object.fromEntries(LEGEND.map(([k]) => [k, allNodes.filter((n) => n.kind === k).length]));
  const pinned = caseData.theories.find((t) => t.id === pinnedId) || (inv && inv.theories.find((t) => t.id === pinnedId));

  return (
    <div className="case-layout">
      <motion.section className="board" animate={shake} aria-label="Evidence board">
        <div className="board-legend" aria-label="What's on the board">
          {LEGEND.map(([k, label]) => (
            <span key={k} className={`legend legend-${k}`}>
              <i aria-hidden="true" />
              {counts[k]} {label}
            </span>
          ))}
          <button className="link-btn on-cork" onClick={() => { setFocus(null); flow.fitView({ padding: 0.12, duration: 500 }); }}>
            Reset view
          </button>
        </div>

        <ReactFlow
          nodes={displayNodes}
          edges={displayEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={(_, n) => {
            setSelectedId(n.id);
            // glide the card up so the details drawer never covers it
            const w = n.measured?.width || 210;
            const h = n.measured?.height || 130;
            flow.setCenter(n.position.x + w / 2, n.position.y + h / 2 + 110, { zoom: Math.max(flow.getZoom(), 0.85), duration: 450 });
          }}
          onNodeMouseEnter={(_, n) => setHoverId(n.id)}
          onNodeMouseLeave={() => setHoverId(null)}
          onPaneClick={() => { setSelectedId(null); setFocus(null); stopTrail(); }}
          nodesConnectable={false}
          minZoom={0.25}
          maxZoom={1.8}
          fitView
          proOptions={{ hideAttribution: false }}
        >
          <Controls showInteractive={false} position="bottom-right" />
        </ReactFlow>

        <div className="lamp" aria-hidden="true" />

        <AnimatePresence>
          {trail && (
            <motion.div
              key={trail.step + trail.note}
              className="trail-caption"
              role="status"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <div className="trail-step">{trail.note === 'Conclusion' ? 'Conclusion' : `Step ${trail.step} of ${trail.total}`}</div>
              {trail.note !== 'Conclusion' && <div className="trail-note">{trail.note}</div>}
              {trail.thought && <div className="trail-thought">“{trail.thought}”</div>}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {selected && (
            <LeadDrawer
              key={selected.id}
              node={selected}
              following={following === selected.id}
              followed={followed.has(selected.id)}
              onClose={() => setSelectedId(null)}
              onFollow={() => follow(selected)}
              onAsk={() => askAbout(selected)}
              onOpen={() => api.openUrl(selected.url)}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {stamp && (
            <motion.div
              className="big-stamp"
              initial={{ scale: 3.2, opacity: 0, rotate: -24 }}
              animate={{ scale: 1, opacity: 1, rotate: -12 }}
              exit={{ opacity: 0, transition: { duration: 0.5 } }}
              transition={{ type: 'spring', stiffness: 520, damping: 22 }}
              role="status"
            >
              Case closed
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>

      <Notebook
        caseData={caseData}
        focusId={focus && focus.id}
        onFocus={doFocus}
        pinnedId={pinnedId}
        onPin={setPinnedId}
        onAsk={askGeneral}
        onClose={() => setClosing(true)}
        extraNotes={[...extraNotes, ...((inv && inv.notes) || [])]}
        closed={closed}
        hasFindings={!!inv}
        findings={
          <Findings
            inv={inv}
            running={running}
            onRun={runArgus}
            onFocus={doFocus}
            focusId={focus && focus.id}
            onMark={mark}
            pinnedId={pinnedId}
            onPin={setPinnedId}
            onReplay={replay}
            replaying={!!trail}
            label={labelOf}
            closed={!!closed}
          />
        }
      />

      {closing && <CloseCase caseData={caseData} pinned={pinned} onCancel={() => setClosing(false)} onSubmit={submitClose} />}
    </div>
  );
}

export default function Board(props) {
  return (
    <ReactFlowProvider>
      <BoardInner {...props} />
    </ReactFlowProvider>
  );
}
