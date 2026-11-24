// Talks to the Forge backend inside Jira; falls back to bundled mock data in a plain browser,
// so the board can be designed and demoed without a Jira site.
import mockCase from './mock/case.json';
import mockLeads from './mock/leads.json';
import mockArchive from './mock/archive.json';
import mockInvestigation from './mock/investigation.json';

export const AGENT = { type: 'forge', agentKey: 'detective', agentName: 'Argus Detective' };

export const inForge = typeof window !== 'undefined' && window.self !== window.top;

let bridgePromise;
const bridge = () => (bridgePromise ||= import('@forge/bridge'));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Which view to show, and for which issue. */
export async function getContext() {
  if (!inForge) {
    const params = new URLSearchParams(window.location.search);
    return { mode: params.get('view') || 'board', issueKey: 'PAY-311', mock: true };
  }
  const { view } = await bridge();
  const ctx = await view.getContext();
  const ext = ctx.extension || {};
  if (ext.modal && ext.modal.issueKey) return { mode: 'board', issueKey: ext.modal.issueKey, inModal: true };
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

// In the preview, ?fresh=1 starts with no investigation so the "Run Argus" flow can be shown.
let mockInv = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('fresh') ? null : mockInvestigation;
let mockRunningSince = null;

/** The latest Argus investigation of an issue, and whether one is running now. */
export async function getInvestigation(issueKey) {
  if (!inForge) {
    await wait(250);
    if (mockRunningSince && Date.now() - mockRunningSince > 4200) {
      mockRunningSince = null;
      mockInv = { ...structuredClone(mockInvestigation), trigger: 'manual', finishedAt: new Date().toISOString() };
    }
    return {
      investigation: mockInv && structuredClone(mockInv),
      running: mockRunningSince ? { state: 'running', trigger: 'manual', at: new Date(mockRunningSince).toISOString() } : null,
    };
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

export async function listArchive() {
  if (!inForge) return (await wait(300), structuredClone(mockArchive));
  const { invoke } = await bridge();
  return invoke('listArchive');
}

/** Opens the full board in a Jira modal (from the issue panel or the archive). */
export async function openBoardModal(issueKey) {
  if (!inForge) {
    window.location.search = '?view=board';
    return;
  }
  const { Modal } = await bridge();
  await new Modal({ size: 'max', context: { issueKey }, title: `Case file ${issueKey}` }).open();
}

/** Opens Rovo chat with the Detective. Returns false when Rovo isn't available. */
export async function askDetective(prompt) {
  if (!inForge) return 'mock';
  const { rovo } = await bridge();
  try {
    if (rovo.isEnabled && !(await rovo.isEnabled())) return false;
    await rovo.open({ ...AGENT, prompt });
    return true;
  } catch (e) {
    return false;
  }
}

export async function openUrl(url) {
  if (!url) return;
  if (!inForge) return void window.open(url, '_blank', 'noopener');
  const { router } = await bridge();
  return router.open(url);
}
