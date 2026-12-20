import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow, ReactFlowProvider, useNodesState, useEdgesState, useReactFlow, useNodesInitialized, Controls, Background, useStore,
} from '@xyflow/react';
import { AnimatePresence, motion, useAnimationControls } from 'framer-motion';
import { nodeTypes } from './cards.jsx';
import { edgeTypes } from './StringEdge.jsx';
import Notebook from './Notebook.jsx';
import LeadDrawer from './LeadDrawer.jsx';
import CloseCase from './CloseCase.jsx';
import Findings from './Findings.jsx';
import CaseSummary from './CaseSummary.jsx';
import { Icon, Lozenge, Spinner } from './ui.jsx';
import { layoutCase, rotationFor, sizeOf, zoneFrames } from '../layout.js';
import * as api from '../api.js';


function toFlowNode({ node, x, y, order }, baseDelay = 0.15) {
  return {
    id: node.id,
    type: node.restricted ? 'restricted' : node.kind,
    position: { x, y },
    data: { node, rot: node.kind === 'victim' ? -1.2 : rotationFor(node.id), delay: baseDelay + order * 0.07 },
  };
}

/** Puts every card back in its zone, after new cards join the board. Cards glide to their new places. */
function relayout(flowNodes) {
  const pos = new Map(layoutCase(flowNodes.map((n) => n.data.node)).map((p) => [p.node.id, { x: p.x, y: p.y }]));
  return flowNodes.map((n) => (pos.has(n.id) ? { ...n, position: pos.get(n.id) } : n));
}

/** The same person, issue or document, whatever card id it arrived with. */
function identity(n) {
  return n.accountId ? `p:${n.accountId}` : n.key ? `k:${n.key}` : n.url ? `u:${n.url}` : `t:${n.kind}:${n.title}`;
}

function toFlowEdge(e, delay) {
  return { id: e.id, source: e.source, target: e.target, type: 'string', data: { relation: e.relation, delay } };
}

const PHASE_TEXT = {
  queued: 'Queued. Argus starts in a few seconds.',
  opening: 'Opening the case file…',
  thinking: 'Studying the board, deciding where to start…',
  checking: 'Checking every claim against the evidence…',
};

/** What Argus is doing right now, pinned to the top of the board while a run is in flight. */
function LiveCaption({ running }) {
  const steps = (running.steps || []).filter((st) => st.tool !== 'submit_findings');
  const last = steps[steps.length - 1];
  const reading = running.phase === 'reading' && last;
  return (
    <motion.div
      className="trail-caption live-caption"
      role="status"
      aria-live="polite"
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
    >
      <div className="trail-step">
        <Spinner size={14} /> Investigating{steps.length ? ` · step ${steps.length}` : ''}
      </div>
      <motion.div key={reading ? last.n : running.phase || running.state} className="trail-note" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        {reading ? last.note : PHASE_TEXT[running.phase || running.state] || PHASE_TEXT.thinking}
      </motion.div>
      {reading && last.thought && <div className="trail-thought">“{last.thought}”</div>}
    </motion.div>
  );
}

// Below this zoom the small print on cards is unreadable, so cards show only their key, status and a larger title.
const FAR_ZOOM = 0.85;

function BoardInner({ caseData, onToast }) {
  const flow = useReactFlow();
  const canvasRef = useRef(null);
  const far = useStore((s) => s.transform[2] < FAR_ZOOM);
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
  const [inv, setInv] = useState(null);
  const [running, setRunning] = useState(null);
  const [pollTick, setPollTick] = useState(0);
  const [summaryHidden, setSummaryHidden] = useState(false);
  const [maxed, setMaxed] = useState(false); // full screen: the board takes the whole view
  const [notesOpen, setNotesOpen] = useState(false); // in full screen, the notebook slides over the board
  const [trail, setTrail] = useState(null); // { step, total, note, thought }
  const [justFinished, setJustFinished] = useState(null); // the conclusion caption after a live run
  const trailTimer = useRef([]);
  const merged = useRef(null);
  const wasRunning = useRef(false);
  const shownStep = useRef(0);
  const runBaseline = useRef(null); // finishedAt of the investigation on file when the current run started
  const finishedTimer = useRef(null);

  // Argus on Watch: load the latest investigation, and poll while one is running, fast enough to watch it work.
  useEffect(() => {
    let alive = true;
    let timer;
    const load = async () => {
      try {
        const res = await api.getInvestigation(caseData.caseNumber);
        if (!alive) return;
        setInv(res.investigation);
        setRunning(res.running);
        if (res.running) timer = setTimeout(load, 1500);
      } catch (e) {
        if (alive) setRunning(null);
      }
    };
    load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [caseData.caseNumber, pollTick]);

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

  /** Pins cards the agent found into their zones. Safe to call repeatedly. */
  const pinAgentCards = useCallback(
    ({ addedNodes = [], addedEdges = [], steps = [] }, delay = 0.6) => {
      setNodes((ns) => {
        const have = new Set(ns.map((n) => n.id));
        const fresh = addedNodes.filter((n) => !have.has(n.id));
        if (!fresh.length) return ns;
        const add = fresh.map((n, i) => toFlowNode({ node: n, x: 0, y: 0, order: i }, delay));
        return relayout([...ns, ...add.map((n) => ({ ...n, data: { ...n.data, agent: true } }))]);
      });
      setEdges((es) => {
        const have = new Set(es.map((e) => e.id));
        const fresh = addedEdges.filter((e) => !have.has(e.id) && e.source && e.target);
        return fresh.length ? [...es, ...fresh.map((e, i) => toFlowEdge(e, delay + 0.3 + i * 0.08))] : es;
      });
      setFollowed((s) => {
        const add = steps.filter((st) => st.tool === 'follow_lead' && st.cards[0] && !s.has(st.cards[0]));
        if (!add.length) return s;
        const next = new Set(s);
        for (const st of add) next.add(st.cards[0]);
        return next;
      });
    },
    [setNodes, setEdges]
  );

  // A finished investigation: make sure everything it found is on the board.
  useEffect(() => {
    if (!inv || merged.current === inv.finishedAt || !nodes.length) return;
    merged.current = inv.finishedAt;
    pinAgentCards(inv);
    if (!wasRunning.current) setTimeout(() => flow.fitView({ padding: 0.12, duration: 600 }), 450);
  }, [inv, nodes.length, pinAgentCards, flow]);

  // A run in flight: pin new cards as they're found, and follow the agent to whatever it's looking at.
  useEffect(() => {
    if (!running || !nodes.length) return;
    const steps = (running.steps || []).filter((st) => st.tool !== 'submit_findings');
    pinAgentCards(running, 0.05);
    if (steps.length > shownStep.current) {
      shownStep.current = steps.length;
      const last = steps[steps.length - 1];
      const ids = last.cards.length ? last.cards : ['victim'];
      setFocus({ id: `live-${steps.length}`, ids: new Set(ids) });
      // wait a beat so freshly pinned cards are measured before framing them
      setTimeout(() => flow.fitView({ nodes: [...ids, 'victim'].map((id) => ({ id })), padding: 0.35, maxZoom: 1, duration: 700 }), 250);
    }
  }, [running, nodes.length, pinAgentCards, flow]);

  // The run just ended: show the conclusion on the board, or say plainly that it didn't finish.
  useEffect(() => {
    if (running) {
      if (!wasRunning.current) {
        wasRunning.current = true;
        // Remember which investigation was on file when this run started, to tell a new result from an old one.
        runBaseline.current = inv ? inv.finishedAt : null;
      }
      return;
    }
    if (!wasRunning.current) return;
    wasRunning.current = false;
    shownStep.current = 0;
    if (!inv || inv.finishedAt === runBaseline.current) {
      // The run ended without storing a new investigation: it failed.
      setFocus(null);
      onToast(
        inv
          ? "Argus couldn't finish this investigation. The findings in the notebook are from the previous run. Try again in a minute."
          : "Argus couldn't finish this investigation. The board and the rule hunches still work. Try again in a minute."
      );
      return;
    }
    const top = inv.theories[0];
    setSummaryHidden(false); // a new verdict is worth showing, even if the old one was dismissed
    setJustFinished({ text: top ? top.text : inv.summary, count: inv.theories.length });
    if (top) {
      const ids = top.evidence.map((e) => e.card);
      setFocus({ id: top.id, ids: new Set(ids) });
      setTimeout(() => flow.fitView({ nodes: [...ids, 'victim'].map((id) => ({ id })), padding: 0.35, maxZoom: 1, duration: 800 }), 300);
    }
    const n = inv.theories.length;
    onToast(`Argus finished: ${n} ${n === 1 ? 'theory' : 'theories'}, with evidence. See the notebook.`, 'success');
    // Not tied to this effect's cleanup: confirming a theory changes `inv` and would cancel the timer.
    clearTimeout(finishedTimer.current);
    finishedTimer.current = setTimeout(() => setJustFinished(null), 8000);
  }, [running, inv, flow, onToast]);

  useEffect(() => () => clearTimeout(finishedTimer.current), []);

  const focusIds = focus ? focus.ids : null;
  const allNodes = useMemo(() => nodes.map((n) => n.data.node), [nodes]);
  const selected = allNodes.find((n) => n.id === selectedId) || null;

  // A labelled frame around each zone, drawn under the cards and following them when they move.
  const frames = useMemo(
    () =>
      zoneFrames(
        nodes.map((n) => {
          const [w, h] = sizeOf(n.data.node.kind);
          return { kind: n.data.node.kind, x: n.position.x, y: n.position.y, w: n.measured?.width || w, h: n.measured?.height || h };
        })
      ).map((z) => ({
        id: `zone-${z.kind}`,
        type: 'zone',
        position: { x: z.x, y: z.y },
        data: z,
        // sized up front: frames aren't kept in board state, so React Flow would never measure them
        width: z.w,
        height: z.h,
        measured: { width: z.w, height: z.h },
        draggable: false,
        selectable: false,
        focusable: false,
      })),
    [nodes]
  );

  const displayNodes = useMemo(
    () => [
      ...frames,
      ...nodes.map((n) => ({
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
    ],
    [frames, nodes, focusIds, selectedId, followed, closed]
  );

  // The story: with nothing else focused, the strings to the top theory's evidence stay lit and the rest go quiet,
  // so the board tells you where to look first.
  const storyIds = useMemo(() => {
    const top = inv && inv.theories.find((t) => t.status !== 'ruled-out');
    const ids = top ? top.evidence.map((e) => e.card) : (caseData.theories[0] && caseData.theories[0].focus) || [];
    // the case card itself sits at the centre of every string, so it can't mark one out
    const story = ids.filter((id) => id !== 'victim');
    return story.length ? new Set(story) : null;
  }, [inv, caseData]);

  const displayEdges = useMemo(
    () => [
      ...edges.map((e) => {
        const lit = (focusIds && (focusIds.has(e.target) || focusIds.has(e.source))) || hoverId === e.target || hoverId === e.source || selectedId === e.target;
        const inStory = !focusIds && storyIds && (storyIds.has(e.target) || (e.source !== 'victim' && storyIds.has(e.source)));
        const quiet = !focusIds && storyIds && !inStory && !lit;
        return { ...e, data: { ...e.data, focused: !!lit || !!inStory, dimmed: !!focusIds && !lit, quiet: !!quiet || !!trail } };
      }),
      // during a replay, the path Argus walked, hop by hop
      ...((trail && trail.hops) || []).map((h) => ({
        id: `trail-${h.n}`,
        source: h.from,
        target: h.to,
        type: 'trail',
        selectable: false,
        focusable: false,
        data: { n: h.n, current: trail.current === h.n },
      })),
    ],
    [edges, focusIds, hoverId, selectedId, storyIds, trail]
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
      if (res === 'mock') onToast(`In Jira, this opens Rovo chat with the Detective: “${prompt}”`, 'info');
      else if (res === false)
        onToast(
          "Rovo isn't turned on for this site yet, so the Detective can't chat. To turn it on, a site or organization admin opens Atlassian Administration, finds Rovo and activates it for this site; then reload this page. Everything else in Argus works without it.",
          'warning',
          { label: 'Open Atlassian Administration', onClick: () => api.openUrl(api.ROVO_ADMIN_URL) }
        );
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
      setNodes((ns) => relayout([...ns, ...fresh.map((x, i) => toFlowNode({ node: x, x: 0, y: 0, order: i }, 0.05))]));
      setEdges((es) => [...es, ...newEdges.map((e, i) => toFlowEdge(e, 0.25 + i * 0.08))]);
      setFollowed((s) => new Set(s).add(n.id));
      setExtraNotes((xs) => [...lead.notes.map((note) => ({ ...note, id: `${n.key}-${note.id}`, clue: `${n.key}: ${note.clue}`, focus: [n.id] })), ...xs]);
      const frame = [n.id, ...fresh.map((f) => f.id), ...reconnect.map((r) => r.existing)];
      setTimeout(() => flow.fitView({ nodes: frame.map((id) => ({ id })), padding: 0.25, maxZoom: 0.95, duration: 700 }), 120);
      if (!fresh.length && !reconnect.length) onToast(`${n.key} has no new leads. Dead end.`, 'info');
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
    // The path Argus walked: from the case to the first card of each step it read, in order.
    const onBoard = new Set(nodes.map((n) => n.id));
    const seq = ['victim', ...steps.map((s) => s.cards.find((id) => onBoard.has(id)) || 'victim')];
    const hopsUpTo = (i) => {
      const hops = [];
      for (let j = 1; j <= i + 1; j++) if (seq[j - 1] !== seq[j]) hops.push({ from: seq[j - 1], to: seq[j], n: j });
      return hops;
    };
    steps.forEach((s, i) => {
      trailTimer.current.push(
        setTimeout(() => {
          const hops = hopsUpTo(i);
          const moved = hops.length && hops[hops.length - 1].n === i + 1;
          setTrail({ step: i + 1, total: steps.length, note: s.note, thought: s.thought, hops, current: moved ? i + 1 : null });
          const ids = s.cards.length ? s.cards : ['victim'];
          setFocus({ id: `trail-${i}`, ids: new Set(ids) });
          flow.fitView({ nodes: [...ids, 'victim'].map((id) => ({ id })), padding: 0.35, maxZoom: 1, duration: 700 });
        }, i * DWELL)
      );
    });
    trailTimer.current.push(
      setTimeout(() => {
        const top = inv.theories[0];
        setTrail({ step: steps.length, total: steps.length, note: 'Conclusion', thought: top ? top.text : inv.summary, hops: hopsUpTo(steps.length - 1), current: null });
        if (top) doFocus(top.id, top.evidence.map((e) => e.card));
      }, steps.length * DWELL)
    );
    trailTimer.current.push(setTimeout(() => setTrail(null), steps.length * DWELL + 4200));
  };

  useEffect(() => stopTrail, [stopTrail]);

  const runArgus = async () => {
    stopTrail();
    setJustFinished(null);
    setSelectedId(null);
    setRunning({ state: 'queued', phase: 'queued', trigger: 'manual', at: new Date().toISOString(), steps: [] });
    try {
      await api.startInvestigation(caseData.caseNumber);
      setPollTick((n) => n + 1);
    } catch (e) {
      setRunning(null);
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
    const n =
      allNodes.find((x) => x.id === id) || (inv && ((inv.addedNodes || []).find((x) => x.id === id) || (inv.cards && inv.cards[id])));
    if (!n) return 'an item on the board'; // never the raw id: it can carry a restricted issue key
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
    setStamp(true);
    shake.start({ x: [0, -7, 6, -4, 3, 0], transition: { duration: 0.45, delay: 0.32 } });
    setTimeout(() => setStamp(false), 2600);
    setFocus(null);
    setSelectedId(null);
    const called = record.agent ? (record.agent.hit ? ` Argus called it (theory ${record.agent.rank}).` : ' Argus missed this one.') : '';
    onToast((record.followUps?.length ? `Filed. Follow-ups opened: ${record.followUps.join(', ')}.` : 'Filed in the Cold Case Archive.') + called, 'success');
  };

  // Full screen uses the browser's full screen where the frame allows it, and always hides the side panel.
  // The board refits itself whenever its size changes (see the ResizeObserver below), so nothing to do here.
  const refit = () => {};

  // Maximize, Restore, or a resized window: once the board has settled at its new size, frame the cards again.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    let last = null;
    let timer;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (last && Math.abs(width - last.width) < 40 && Math.abs(height - last.height) < 40) return;
      const first = !last;
      last = { width, height };
      if (first) return; // the first framing happens when the cards are measured
      clearTimeout(timer);
      timer = setTimeout(() => flow.fitView({ padding: 0.12, duration: 400 }), 180);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      clearTimeout(timer);
    };
  }, [flow]);
  const toggleMax = async () => {
    const next = !maxed;
    setMaxed(next);
    setNotesOpen(false);
    try {
      if (next && document.fullscreenEnabled && !document.fullscreenElement) await document.documentElement.requestFullscreen();
      if (!next && document.fullscreenElement) await document.exitFullscreen();
    } catch {
      // the frame doesn't allow browser full screen: the board still fills the window
    }
    refit();
  };
  // The header's Maximize / Restore button asks through a window event; tell it the current state back.
  const toggleRef = useRef(toggleMax);
  toggleRef.current = toggleMax;
  useEffect(() => {
    const onToggle = () => toggleRef.current();
    window.addEventListener('argus:toggle-max', onToggle);
    return () => window.removeEventListener('argus:toggle-max', onToggle);
  }, []);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('argus:max-state', { detail: maxed }));
  }, [maxed]);

  useEffect(() => {
    document.documentElement.classList.toggle('is-max', maxed);
    if (!maxed) return undefined;
    const onFs = () => { if (!document.fullscreenElement) { setMaxed(false); setNotesOpen(false); refit(); } };
    const onKey = (e) => { if (e.key === 'Escape' && !document.fullscreenElement && !selectedId && !closing) { setMaxed(false); refit(); } };
    document.addEventListener('fullscreenchange', onFs);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('fullscreenchange', onFs); window.removeEventListener('keydown', onKey); };
  }, [maxed, selectedId, closing]);

  const pinned = caseData.theories.find((t) => t.id === pinnedId) || (inv && inv.theories.find((t) => t.id === pinnedId));
  // Whether the verdict bar has anything to show (it mirrors CaseSummary's own check).
  const hasVerdict = !!((inv && inv.theories.some((t) => t.status !== 'ruled-out')) || caseData.theories[0]);

  return (
    <div className={`case-layout ${maxed ? 'is-max' : ''} ${notesOpen ? 'notes-open' : ''}`}>
      <motion.section className={`board ${far ? 'zoom-far' : ''}`} animate={shake} aria-label="Evidence board">
        <AnimatePresence>
          {!summaryHidden && !running && (
            <CaseSummary
              key="summary"
              inv={inv}
              caseData={caseData}
              closed={!!closed}
              onShow={doFocus}
              onConfirm={(id) => mark(id, 'confirmed')}
              onRun={runArgus}
              onReplay={replay}
              onHide={() => setSummaryHidden(true)}
            />
          )}
        </AnimatePresence>

        <div className="board-canvas" ref={canvasRef}>
        {/* the zones label and count the cards, so the toolbar only holds view controls */}
        <div className="board-toolbar" aria-label="Board view">
          {running && (
            <Lozenge appearance="inprogress" bold className="live-badge">Argus is investigating</Lozenge>
          )}
          {summaryHidden && !running && hasVerdict && (
            <button className="btn btn-subtle btn-compact" onClick={() => setSummaryHidden(false)} title="Show Argus's verdict again">
              <Icon name="sparkle" size={14} /> {inv && inv.theories.length ? 'Verdict' : 'Top hunch'}
            </button>
          )}
          <button className="btn btn-subtle btn-compact btn-icon" onClick={() => { setFocus(null); flow.fitView({ padding: 0.12, duration: 500 }); }} aria-label="Reset view" title="Reset view">
            <Icon name="refresh" size={14} />
          </button>
          {maxed && (
            <button className={`btn btn-subtle btn-compact ${notesOpen ? 'is-on' : ''}`} onClick={() => setNotesOpen((o) => !o)} aria-pressed={notesOpen}>
              <Icon name="page" size={14} /> Notebook
            </button>
          )}
          <button className="btn btn-subtle btn-compact btn-icon" onClick={toggleMax} aria-pressed={maxed} aria-label={maxed ? 'Exit full screen' : 'Full screen'} title={maxed ? 'Exit full screen (Esc)' : 'Full screen'}>
            <Icon name={maxed ? 'minimize' : 'maximize'} size={14} />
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
            if (n.type === 'zone') return;
            setSelectedId(n.id);
            // glide the card up so the details drawer never covers it
            const w = n.measured?.width || 210;
            const h = n.measured?.height || 130;
            flow.setCenter(n.position.x + w / 2, n.position.y + h / 2 + 110, { zoom: Math.max(flow.getZoom(), 0.85), duration: 450 });
          }}
          onNodeMouseEnter={(_, n) => n.type !== 'zone' && setHoverId(n.id)}
          onNodeMouseLeave={() => setHoverId(null)}
          onPaneClick={() => { setSelectedId(null); setFocus(null); setNotesOpen(false); stopTrail(); setJustFinished(null); }}
          nodesConnectable={false}
          minZoom={0.25}
          maxZoom={1.8}
          fitView
          proOptions={{ hideAttribution: false }}
        >
          <Background variant="dots" gap={22} size={1.6} />
          <Controls showInteractive={false} position="bottom-right" />
        </ReactFlow>

        <AnimatePresence>
          {running ? (
            <LiveCaption key="live" running={running} />
          ) : justFinished ? (
            <motion.div
              key="finished"
              className="trail-caption live-caption is-done"
              role="status"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <div className="trail-step"><Icon name="success" size={14} /> Case cracked · {justFinished.count} {justFinished.count === 1 ? 'theory' : 'theories'}</div>
              <div className="trail-note">{justFinished.text}</div>
              <div className="trail-thought">The evidence is lit up on the board. The full findings are in the notebook.</div>
            </motion.div>
          ) : trail && (
            <motion.div
              key={trail.step + trail.note}
              className="trail-caption"
              role="status"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <div className="trail-step">{trail.note === 'Conclusion' ? 'Conclusion' : `Step ${trail.step} of ${trail.total}`}</div>
              <div className="trail-progress" aria-hidden="true"><span style={{ width: `${(trail.step / trail.total) * 100}%` }} /></div>
              {trail.note !== 'Conclusion' && <div className="trail-note">{trail.note}</div>}
              {trail.thought && <div className="trail-thought">“{trail.thought}”</div>}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {stamp && (
            <motion.div
              className="big-stamp"
              initial={{ scale: 0.85, opacity: 0, x: '-50%', y: '-40%' }}
              animate={{ scale: 1, opacity: 1, x: '-50%', y: '-50%' }}
              exit={{ opacity: 0, transition: { duration: 0.5 } }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              role="status"
            >
              <Icon name="success" size={24} /> Case closed
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {selected && (
            <LeadDrawer
              key={selected.id}
              node={selected}
              caseNumber={caseData.caseNumber}
              following={following === selected.id}
              followed={followed.has(selected.id)}
              onClose={() => setSelectedId(null)}
              onFollow={() => follow(selected)}
              onAsk={() => askAbout(selected)}
              onOpen={() => api.openUrl(selected.url)}
            />
          )}
        </AnimatePresence>

        </div>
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
        onHide={maxed ? () => setNotesOpen(false) : undefined}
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
