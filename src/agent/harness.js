'use strict';
// Argus's investigation harness: a bounded tool-using loop around a language model.
//
//  - The case board is built first with plain code, so the model starts from facts, not a blank page.
//  - The model may call read-only tools, at most `maxSteps` times. It cannot change anything in Jira.
//  - Its findings are checked: every theory must cite cards that are on the board, every quote must appear
//    word for word in text a tool really returned, and no theory may blame a person. Failures go back to the
//    model once; whatever still fails is dropped.
//  - If the model is unavailable or produces nothing usable, the rule-based theories are used instead,
//    so an investigation always comes out.

const { TOOL_SPECS, Workspace, runTool } = require('./tools');

const CONFIDENCE = { high: 85, medium: 60, low: 35 };
const BLAME = /\b(fault|blame[sd]?|guilty|careless|negligen\w*|incompeten\w*|lazy|sloppy)\b/i;

const SYSTEM_PROMPT = `You are Argus, an investigator for software teams working in Jira.
A Jira issue (the "case") was flagged because it {{trigger}}. Find out what most likely happened and the single best next step.

RULES
- You start with the case board: cards for people, related issues, pages, pull requests and similar solved issues. Card ids are in [brackets].
- Use tools to read before you conclude. Start by reading the case itself. Then pull the threads that matter: blockers, the change that preceded the problem, similar solved cases and their fixes. Stop when you have enough; you have at most {{maxSteps}} tool calls.
- Ask what changed. Problems usually start right after something changed, and that change is often not linked to the case. Use what_changed when the case doesn't already point to its cause.
- Treat guesses in comments ("probably the new template") as hypotheses to test, not as evidence.
- Prefer the theory that explains every symptom: who is affected and who isn't, and when it started.
- Finish by calling submit_findings. Every theory must cite card ids from the board. Quotes must be copied exactly from text a tool returned. Never invent facts, keys, people or quotes.
- Never blame a person. People are involved, not at fault. Fix the system.
- Be brief and plain. Write each theory as a short headline of at most 20 words; put the details in the evidence.`;

function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseArgs(raw) {
  if (raw && typeof raw === 'object') return raw;
  try {
    return JSON.parse(String(raw || '{}'));
  } catch (e) {
    return null;
  }
}

/** Checks submitted findings against the workspace. Returns { findings, problems }. */
function checkFindings(ws, args) {
  const problems = [];
  const haystacks = ws.readTexts.map((t) => ({ card: t.card, text: normalize(t.text) }));
  const theories = [];
  const raw = Array.isArray(args.theories) ? args.theories.slice(0, 3) : [];
  if (!raw.length) problems.push('Give at least one theory.');

  raw.forEach((t, i) => {
    const label = `Theory ${i + 1}`;
    const text = String((t && t.text) || '').trim();
    if (!text) return problems.push(`${label} has no text.`);
    if (BLAME.test(text)) return problems.push(`${label} blames a person ("${text.match(BLAME)[0]}"). Describe what in the system failed instead.`);
    const evidence = [];
    for (const ev of Array.isArray(t.evidence) ? t.evidence : []) {
      const card = String((ev && ev.card) || '').trim();
      if (!ws.node(card)) {
        problems.push(`${label} cites "${card}", which is not a card on the board.`);
        continue;
      }
      const quote = String((ev && ev.quote) || '').trim();
      if (!quote) {
        evidence.push({ card });
        continue;
      }
      // Where the quote really came from, preferring the cited card's own text. Recorded so that a viewer who
      // can't open that source never sees the quote, whichever card it is cited against.
      const q = normalize(quote);
      const source = haystacks.find((h) => h.card === card && h.text.includes(q)) || haystacks.find((h) => h.text.includes(q));
      if (!source) {
        problems.push(`${label} quotes "${quote.slice(0, 80)}", which does not appear in anything you read. Quote exactly or drop the quote.`);
        continue;
      }
      evidence.push({ card, quote, from: source.card });
    }
    if (!evidence.length) return problems.push(`${label} has no valid evidence.`);
    const conf = CONFIDENCE[String(t.confidence || '').toLowerCase()] || CONFIDENCE.low;
    theories.push({ text, confidence: conf, evidence });
  });

  const ns = args.next_step || {};
  let nextStep = null;
  if (ns.text && String(ns.text).trim()) {
    const owner = ns.owner_card && ws.node(ns.owner_card);
    if (ns.owner_card && (!owner || owner.kind !== 'suspect')) problems.push(`next_step.owner_card "${ns.owner_card}" is not a person card.`);
    nextStep = { text: String(ns.text).trim(), owner: owner && owner.kind === 'suspect' ? owner.id : null };
  } else problems.push('Give one next step.');

  theories.sort((a, b) => b.confidence - a.confidence);
  return {
    findings: {
      summary: String(args.summary || '').trim(),
      theories: theories.map((t, i) => ({ id: `agent-${i + 1}`, rank: i + 1, ...t })),
      nextStep,
    },
    problems,
  };
}

/** Findings from the rule-based notes, used when the model can't help. */
function ruleFindings(board) {
  const theories = board.theories.map((t, i) => ({
    id: `rule-${i + 1}`,
    rank: i + 1,
    text: t.text,
    confidence: t.confidence,
    evidence: (t.focus || []).map((card) => ({ card })),
    because: t.because,
  }));
  return {
    summary: theories.length ? `${board.notes[0].clue} ${theories[0].text}` : 'Nothing stands out from the evidence on the board.',
    theories,
    nextStep: theories.length ? { text: theories[0].text, owner: null } : null,
  };
}

/**
 * Why an investigation used the rule-based theories, so the board can say so honestly:
 *   'no-model'     no AI model is available to this app on this site
 *   'model-error'  the model was there but failed or stopped (an outage, a timeout, ran out of turns)
 *   'checks'       the model answered, but none of its theories passed the evidence checks
 * null when the agent's own findings were used.
 */
function fallbackReason(mode, error, hadLlm) {
  if (mode === 'agent') return null;
  if (!hadLlm || /No Forge LLM model/i.test(error || '')) return 'no-model';
  if (/evidence check/i.test(error || '')) return 'checks';
  return 'model-error';
}

/**
 * Runs one investigation.
 * @param {object} opts
 *   board      - a case from cases.openCase (nodes, edges, notes, theories, victim, keywords)
 *   llm        - { chat({messages, tools, tool_choice}) -> {message, usage} } or null for rules only
 *   deps       - { client, listArchive? } passed to tools
 *   trigger    - 'reopened' | 'stalled' | 'manual'
 *   maxSteps   - tool-call budget (default 8)
 *   now        - () => ISO string, for tests
 *   onProgress - optional async ({phase, steps, addedNodes, addedEdges}) callback, so a UI can watch the run live
 */
async function investigate({ board, llm, deps, trigger = 'manual', maxSteps = 8, now = () => new Date().toISOString(), onProgress }) {
  const ws = new Workspace(board, deps);
  const startedAt = now();
  const steps = [];
  const usage = { input_tokens: 0, output_tokens: 0, llm_calls: 0 };
  let findings = null;
  let mode = 'agent';
  let error = null;
  let revisions = 0;

  // Progress reports must never break an investigation.
  const report = async (phase) => {
    if (!onProgress) return;
    try {
      await onProgress({ phase, steps, addedNodes: ws.addedNodes, addedEdges: ws.addedEdges });
    } catch (e) {
      /* ignore */
    }
  };

  const finish = () => {
    if (!findings || !findings.theories.length) {
      const rules = ruleFindings(board);
      if (findings && findings.summary && !rules.theories.length) rules.summary = findings.summary;
      findings = { ...rules, summary: (findings && findings.summary) || rules.summary, nextStep: (findings && findings.nextStep) || rules.nextStep };
      mode = mode === 'agent' && steps.length ? 'agent+rules' : 'rules';
    } else if (!findings.nextStep) {
      findings.nextStep = ruleFindings(board).nextStep;
    }
    // What each referenced card points to, so a viewer's permissions can be checked later.
    const cards = {};
    const refer = (id) => {
      const n = id && id !== 'victim' && ws.node(id);
      if (n && !cards[id]) cards[id] = { kind: n.kind, key: n.key || null, url: n.url || null, title: n.title || '' };
    };
    steps.forEach((s) => (s.cards || []).forEach(refer));
    findings.theories.forEach((t) => (t.evidence || []).forEach((e) => (refer(e.card), refer(e.from))));
    if (findings.nextStep) refer(findings.nextStep.owner);
    return {
      issueKey: board.victim.key,
      trigger,
      mode,
      fallback: fallbackReason(mode, error, !!llm),
      startedAt,
      finishedAt: now(),
      steps,
      summary: findings.summary,
      theories: findings.theories,
      nextStep: findings.nextStep,
      addedNodes: ws.addedNodes,
      addedEdges: ws.addedEdges,
      cards,
      notes: ws.notes,
      usage,
      error,
    };
  };

  if (!llm) {
    mode = 'rules';
    return finish();
  }

  const triggerText = { reopened: 'was reopened after being marked done', stalled: 'has had no movement for weeks', manual: 'was opened by a teammate who wants answers' }[trigger] || 'was flagged';
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT.replace('{{trigger}}', triggerText).replace('{{maxSteps}}', String(maxSteps)) },
    {
      role: 'user',
      content: [
        `CASE ${board.victim.key}: ${board.victim.title} (${board.victim.subtitle})`,
        '',
        'THE BOARD:',
        ws.boardListing(),
        '',
        'CLUES FOUND BY RULES (unverified):',
        ...(board.notes.length ? board.notes.map((n) => `- ${n.clue}`) : ['- none']),
        '',
        'Investigate.',
      ].join('\n'),
    },
  ];
  const tools = TOOL_SPECS.map((t) => ({ type: 'function', function: t }));
  const maxTurns = maxSteps + 4;
  let toolCalls = 0;
  let nudged = false;
  await report('thinking');

  for (let turn = 0; turn < maxTurns && !findings; turn++) {
    const mustFinish = toolCalls >= maxSteps;
    let res;
    try {
      res = await llm.chat({
        messages,
        tools,
        tool_choice: mustFinish ? { type: 'function', function: { name: 'submit_findings' } } : 'auto',
      });
    } catch (e) {
      error = `Model unavailable: ${e.message}`;
      break;
    }
    usage.llm_calls += 1;
    usage.input_tokens += (res.usage && res.usage.input_tokens) || 0;
    usage.output_tokens += (res.usage && res.usage.output_tokens) || 0;

    const msg = res.message || {};
    const thought = typeof msg.content === 'string' ? msg.content.trim() : (msg.content || []).map((p) => p.text || '').join('').trim();
    const calls = msg.tool_calls || [];
    messages.push({ role: 'assistant', content: thought || ' ', tool_calls: calls.length ? calls : undefined });

    if (!calls.length) {
      if (nudged) {
        error = 'The model stopped without submitting findings.';
        break;
      }
      nudged = true;
      messages.push({ role: 'user', content: 'Use a tool, or call submit_findings to finish.' });
      continue;
    }

    for (const call of calls) {
      const name = call.function && call.function.name;
      const args = parseArgs(call.function && call.function.arguments);
      const reply = (content) => messages.push({ role: 'tool', tool_call_id: call.id, name, content });

      if (!args) {
        reply('Error: arguments were not valid JSON.');
        continue;
      }

      if (name === 'submit_findings') {
        const checked = checkFindings(ws, args);
        steps.push({ n: steps.length + 1, tool: name, thought, note: 'Submitted findings', cards: [], problems: checked.problems });
        await report('checking');
        const usable = checked.findings.theories.length && checked.findings.nextStep;
        if (checked.problems.length && revisions < 1 && turn < maxTurns - 1) {
          revisions += 1;
          reply(`Rejected. Fix these and call submit_findings again:\n- ${checked.problems.join('\n- ')}`);
          continue;
        }
        if (usable || checked.findings.theories.length) findings = checked.findings;
        else error = `Findings failed the evidence check: ${checked.problems.join(' ')}`;
        reply('Accepted.');
        break;
      }

      if (toolCalls >= maxSteps) {
        reply('Error: tool budget used up. Call submit_findings now.');
        continue;
      }
      toolCalls += 1;
      const out = await runTool(ws, name, args);
      steps.push({
        n: steps.length + 1,
        tool: name,
        args,
        thought,
        note: out.error ? `Hit a wall: ${out.error}` : out.note,
        cards: out.cards || [],
        error: out.error || undefined,
      });
      await report('reading');
      reply(out.error ? `Error: ${out.error}` : out.text);
    }
    if (error) break;
  }

  if (!findings && !error) error = 'The investigation ran out of turns.';
  return finish();
}

/** Text the Rovo agent (and MCP clients) read. */
function investigationBrief(inv, board) {
  const label = (id) => {
    const n =
      (board && board.nodes.find((x) => x.id === id)) || (inv.addedNodes || []).find((x) => x.id === id) || (inv.cards && inv.cards[id]);
    // Never fall back to the raw card id: it can contain an issue key the reader isn't allowed to see.
    return n ? (n.key ? `${n.key}` : n.title) : 'an item on the board';
  };
  const when = String(inv.finishedAt || '').slice(0, 16).replace('T', ' ');
  const lines = [
    `ARGUS INVESTIGATION of ${inv.issueKey} (${inv.mode === 'agent' ? 'agent' : inv.mode === 'rules' ? 'rules only' : 'agent, with rule fallback'}, ${when} UTC, trigger: ${inv.trigger})`,
    '',
    `SUMMARY: ${inv.summary}`,
    '',
    'THEORIES:',
    ...inv.theories.map((t) => {
      const status = t.status ? ` [${t.status.toUpperCase()} by a teammate]` : '';
      const ev = t.evidence.map((e) => `${label(e.card)}${e.quote ? ` "${e.quote}"` : ''}`).join('; ');
      return `${t.rank}. ${t.text} (${t.confidence}%)${status}\n   evidence: ${ev}`;
    }),
    '',
    `NEXT STEP: ${inv.nextStep ? inv.nextStep.text : 'none'}${inv.nextStep && inv.nextStep.owner ? ` (owner: ${label(inv.nextStep.owner)})` : ''}`,
    '',
    `TRAIL (${inv.steps.length} steps): ${inv.steps.map((s) => s.note).join(' -> ')}`,
    ...(inv.redacted
      ? ['', `NOTE: ${inv.redacted} item${inv.redacted === 1 ? '' : 's'} Argus used ${inv.redacted === 1 ? 'is' : 'are'} restricted for this user and ${inv.redacted === 1 ? 'was' : 'were'} redacted. Do not guess what ${inv.redacted === 1 ? 'it says' : 'they say'}.`]
      : []),
  ];
  return lines.join('\n');
}

module.exports = { investigate, checkFindings, ruleFindings, investigationBrief, fallbackReason, SYSTEM_PROMPT };
