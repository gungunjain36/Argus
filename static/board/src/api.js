// Talks to the Forge backend inside Jira; falls back to bundled mock data in a plain browser,
// so the board can be designed and demoed without a Jira site.
import mockCase from './mock/case.json';
import mockLeads from './mock/leads.json';
import mockArchive from './mock/archive.json';
import mockInvestigation from './mock/investigation.json';

export const AGENT = { type: 'forge', agentKey: 'detective', agentName: 'Argus Detective' };

// A demo build (VITE_DEMO=1, see `npm run build:demo`) always runs on the bundled mock data, even inside a frame.
export const inForge = !import.meta.env.VITE_DEMO && typeof window !== 'undefined' && window.self !== window.top;

/** Preview options, from the link's #part (works where query strings can't, like hosted demos) or ?query. */
export function previewFlag(name) {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.replace(/^#/, '').split(/[-+]/);
  if (name === 'view') return ['board', 'teaser', 'archive'].find((v) => hash.includes(v)) || new URLSearchParams(window.location.search).get('view');
  return hash.includes(name) || new URLSearchParams(window.location.search).has(name);
}

let bridgePromise;
const bridge = () => (bridgePromise ||= import('@forge/bridge'));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Set by getContext: true when the board is open in a Jira modal.
let openInModal = false;

/** Which view to show, and for which issue. */
export async function getContext() {
  if (!inForge) {
    const params = new URLSearchParams(window.location.search);
    return { mode: previewFlag('view') || params.get('view') || 'board', issueKey: 'PAY-311', mock: true };
  }
  const { view } = await bridge();
  const ctx = await view.getContext();
  const ext = ctx.extension || {};
  if (ext.modal && ext.modal.issueKey) {
    openInModal = true;
    return { mode: 'board', issueKey: ext.modal.issueKey, inModal: true };
  }
  if (ext.issue && ext.issue.key) return { mode: 'teaser', issueKey: ext.issue.key };
  return { mode: 'archive', projectKey: ext.project && ext.project.key };
}

export async function openCase(issueKey) {
  if (!inForge) return (await wait(500), structuredClone(mockCase));
  const { invoke } = await bridge();
  return invoke('openCase', { issueKey });
}

export async function followLead(issueKey, fromNodeId) {
  if (!inForge) {
    await wait(650);
    const lead = mockLeads[issueKey];
    if (!lead) throw new Error(`No more leads on ${issueKey} in the demo data.`);
    return structuredClone(lead);
  }
  const { invoke } = await bridge();
  return invoke('followLead', { issueKey, fromNodeId });
}

export async function closeCase(payload) {
  if (!inForge) {
    await wait(700);
    const t = mockInv && (mockInv.theories.find((x) => x.id === payload.agentTheoryId) || mockInv.theories.find((x) => x.status === 'confirmed'));
    const agent = mockInv ? { hit: !!t, rank: t ? t.rank : null, mode: mockInv.mode } : undefined;
    return { ...payload, agent, followUps: payload.followUps.map((_, i) => `PAY-${400 + i}`), closedAt: new Date().toISOString() };
  }
  const { invoke } = await bridge();
  return invoke('closeCase', payload);
}

// In the preview, ?fresh=1 starts with no investigation so the "Run Argus" flow can be shown,
// and ?fail=1 makes runs fail.
let mockInv = previewFlag('fresh') ? null : mockInvestigation;
let mockRunningSince = null;

const MOCK_STEP_MS = 1700;

/** The preview's stand-in for a run in flight: reveals the demo investigation one step at a time. */
function mockRun() {
  const elapsed = Date.now() - mockRunningSince;
  const all = mockInvestigation.steps;
  const shown = Math.min(all.length, Math.max(0, Math.floor((elapsed - 900) / MOCK_STEP_MS) + 1));
  if (elapsed > 900 + (all.length + 0.6) * MOCK_STEP_MS) return null; // done
  const steps = all.slice(0, shown);
  const seen = new Set(steps.flatMap((x) => x.cards));
  const addedNodes = mockInvestigation.addedNodes.filter((n) => seen.has(n.id));
  const addedEdges = mockInvestigation.addedEdges.filter((e) => addedNodes.some((n) => n.id === e.target));
  const last = steps[steps.length - 1];
  const phase = !elapsed || elapsed < 900 ? 'opening' : !last ? 'thinking' : last.tool === 'submit_findings' ? 'checking' : 'reading';
  return { state: 'running', trigger: 'manual', at: new Date(mockRunningSince).toISOString(), phase, steps, addedNodes, addedEdges };
}

/** The latest Argus investigation of an issue, and whether one is running now (with its steps so far). */
export async function getInvestigation(issueKey) {
  if (!inForge) {
    await wait(150);
    let running = null;
    if (mockRunningSince) {
      running = mockRun();
      if (!running) {
        mockRunningSince = null;
        // ?fail=1 makes preview runs fail, like a run whose model or Jira call errors: nothing new is stored.
        if (!previewFlag('fail')) {
          mockInv = { ...structuredClone(mockInvestigation), trigger: 'manual', finishedAt: new Date().toISOString() };
        }
      }
    }
    return { investigation: mockInv && structuredClone(mockInv), running: running && structuredClone(running) };
  }
  const { invoke } = await bridge();
  return invoke('getInvestigation', { issueKey });
}

export async function startInvestigation(issueKey) {
  if (!inForge) {
    await wait(300);
    mockRunningSince = Date.now();
    return { queued: true };
  }
  const { invoke } = await bridge();
  return invoke('startInvestigation', { issueKey });
}

export async function markTheory(issueKey, theoryId, status) {
  if (!inForge) {
    await wait(200);
    const t = mockInv.theories.find((x) => x.id === theoryId);
    if (status) t.status = status;
    else delete t.status;
    return structuredClone(mockInv);
  }
  const { invoke } = await bridge();
  return invoke('markTheory', { issueKey, theoryId, status });
}

const MOCK_PR = {
  host: 'bitbucket',
  repo: 'acme/payments',
  id: 482,
  title: 'Drop legacy retry wrapper',
  state: 'merged',
  author: 'Marco Silva',
  from: 'chore/drop-retry',
  to: 'main',
  updated: '2026-11-18T10:00:00Z',
  totals: { files: 3, added: 6, removed: 151 },
  files: [
    { path: 'payments/retry_wrapper.py', status: 'removed', added: 0, removed: 120 },
    { path: 'payments/client.py', status: 'modified', added: 4, removed: 18 },
    { path: 'payments/tests/test_retry.py', status: 'removed', added: 0, removed: 13 },
  ],
  comments: [
    { author: 'Lena Park', path: 'payments/client.py', line: 42, text: 'Is SDK v5 live yet? Without the wrapper a slow gateway hits checkout directly.' },
    { author: 'Marco Silva', path: null, line: null, text: 'v5 is close, merging now. We can revert if anything breaks.' },
  ],
};

/** What a linked pull request changed and what reviewers said. Returns { pr } or { error }. */
/** Reads a pull request linked from `issueKey` (the backend checks the link is really there, as this viewer). */
export async function readPullRequest(url, issueKey) {
  if (!inForge) return (await wait(500), { pr: structuredClone(MOCK_PR) });
  const { invoke } = await bridge();
  return invoke('readPullRequest', { url, issueKey });
}

// ---- Load a demo case ----
// The preview fakes the steps, so the flow can be designed and demoed without a Jira site.
const MOCK_DEMO_STEPS = [
  'Checking the project',
  'Filing “Gateway timeout spikes during checkout”',
  'Filing “Payments retry storm after deploy”',
  'Filing “Remove legacy retry wrapper”',
  'Filing “Upgrade gateway SDK to v5”',
  'Filing “Vendor security review for SDK v5”',
  'Filing “Checkout payments failing with gateway timeout after retry change”',
  'Filing “Remove legacy retry wrapper from the refunds client”',
  'Filing “Update payment receipt email copy”',
  'Filing “Add Apple Pay to checkout”',
  'Tying the issues together',
  'Writing a Confluence page',
  'Writing a Confluence page',
  'Writing a Confluence page',
  'Closing the solved cases',
  'Reopening the case',
];
let mockDemoLoaded = false;

/** Whether the demo is already in this project, which Confluence spaces could hold its pages, and the plan. */
export async function demoInfo() {
  if (!inForge) {
    await wait(300);
    return {
      project: 'PAY',
      existing: mockDemoLoaded ? { key: 'PAY-311', summary: mockCase.victim.title } : null,
      spaces: [{ key: 'PAY', name: 'Payments' }, { key: 'ENG', name: 'Engineering' }],
      plan: { title: 'Checkout timeouts after a retry change', issues: 9, pages: 3, total: MOCK_DEMO_STEPS.length },
    };
  }
  const { invoke } = await bridge();
  return invoke('demoInfo');
}

/** Runs one step of loading the demo. Returns { state, next, total, label, done, victim, investigating }. */
export async function demoStep(index, state, space) {
  if (!inForge) {
    await wait(260);
    const total = space ? MOCK_DEMO_STEPS.length : MOCK_DEMO_STEPS.length - 3;
    const done = index === total - 1;
    if (done) mockDemoLoaded = true;
    const labels = space ? MOCK_DEMO_STEPS : MOCK_DEMO_STEPS.filter((l) => !l.startsWith('Writing'));
    return { state: {}, next: done ? null : index + 1, total, label: done ? 'Done' : labels[index + 1], done, victim: done ? 'PAY-311' : null, investigating: done };
  }
  const { invoke } = await bridge();
  return invoke('demoStep', { index, state, space });
}

/** The close check for an issue: { verdict: 'clear' | 'caution', risks, checked }. */
export async function closeCheck(issueKey) {
  if (!inForge) {
    await wait(700);
    return {
      issueKey,
      verdict: 'caution',
      risks: [
        { kind: 'blocker', text: 'Still blocked by DEV-88: Upgrade gateway SDK to v5 (To Do).' },
        { kind: 'reopened', text: 'This issue already came back once. Make sure this fix deals with the cause, not the symptom.' },
        {
          kind: 'warning',
          text: 'Action: never remove the wrapper before SDK v5.',
          source: { title: 'Postmortem: PAY-212 gateway timeouts', url: 'https://example.atlassian.net/wiki/spaces/PAY/pages/901' },
          waitingOn: { key: 'DEV-88', title: 'Upgrade gateway SDK to v5', status: 'To Do' },
        },
      ],
      checked: { pages: 3, issues: 2, archive: 4 },
    };
  }
  const { invoke } = await bridge();
  return invoke('closeCheck', { issueKey });
}

export async function listArchive() {
  if (!inForge) return (await wait(300), structuredClone(mockArchive));
  const { invoke } = await bridge();
  return invoke('listArchive');
}

/** Opens the full board in a Jira modal (from the issue panel or the archive). */
export async function openBoardModal(issueKey) {
  if (!inForge) {
    window.location.hash = 'board';
    return;
  }
  const { Modal } = await bridge();
  await new Modal({ size: 'max', context: { issueKey }, title: `Case file ${issueKey}` }).open();
}

/**
 * Opens Rovo chat with the Detective. Returns false when Rovo isn't available.
 * Rovo chat opens beside the Jira page, which a full-screen modal covers, so from the modal we close the
 * board first: the chat is then in view, next to the issue and its Argus panel.
 */
export async function askDetective(prompt) {
  if (!inForge) return previewFlag('norovo') ? false : 'mock'; // preview: #board-norovo shows a site without Rovo
  const { rovo, view } = await bridge();
  try {
    if (rovo.isEnabled && !(await rovo.isEnabled())) return false;
    await rovo.open({ ...AGENT, prompt });
    if (openInModal) await view.close();
    return true;
  } catch (e) {
    return false;
  }
}

/** Closes the case file (the Jira modal) and goes back to the issue. Returns false where there is no modal. */
export async function closeCaseFile() {
  if (!inForge || !openInModal) return false;
  const { view } = await bridge();
  await view.close();
  return true;
}

/** Where a site admin turns Rovo on. */
export const ROVO_ADMIN_URL = 'https://admin.atlassian.com';

export async function openUrl(url) {
  if (!url) return;
  if (!inForge) return void window.open(url, '_blank', 'noopener');
  const { router } = await bridge();
  return router.open(url);
}
