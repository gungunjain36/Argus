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
  const shake = useAnimationControls();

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
      const placed = layoutLead(from.position, fresh);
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

  const submitClose = async ({ verdict, followUps }) => {
    const record = await api.closeCase({ issueKey: caseData.caseNumber, verdict, followUps });
    setClosing(false);
    setClosed(record);
    setFocus(null);
    setSelectedId(null);
    setStamp(true);
    shake.start({ x: [0, -7, 6, -4, 3, 0], transition: { duration: 0.45, delay: 0.32 } });
    setTimeout(() => setStamp(false), 2600);
    onToast(record.followUps?.length ? `Filed. Follow-ups opened: ${record.followUps.join(', ')}.` : 'Filed in the Cold Case Archive.');
  };

  const counts = Object.fromEntries(LEGEND.map(([k]) => [k, allNodes.filter((n) => n.kind === k).length]));
  const pinned = caseData.theories.find((t) => t.id === pinnedId);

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
          onPaneClick={() => { setSelectedId(null); setFocus(null); }}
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
        extraNotes={extraNotes}
        closed={closed}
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
