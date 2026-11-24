# Argus

**The teammate who investigates while you sleep.**

When a Jira issue is reopened or goes quiet, the context that would crack it is scattered across Jira, Confluence
and pull requests, and lives in people's heads. Argus brings it together at the moment it matters:

- **Argus on Watch**, an autonomous agent, investigates reopened and stalled issues on its own. By the time someone
  looks, the case file is ready: the likely cause, the evidence behind it, a similar past fix, and the next step.
- **The evidence board** shows everything connected to the issue on a corkboard anyone can read in ten seconds:
  people (suspects), related issues (witnesses), pages and pull requests (evidence), and similar solved issues (priors).
- **The Argus Detective**, a Rovo agent, is how you talk to the case. Its tools are reusable Rovo actions and MCP tools.
- **The Cold Case Archive** is the team's memory. Every closed case feeds the next investigation, and Argus keeps
  score of how often it called it.

Built on Atlassian Forge for Codegeist 2026.

## How the agent works

Argus on Watch is a bounded tool-using loop over Forge LLMs (`src/agent/harness.js`).

| Part | What it does |
|---|---|
| Triggers | An issue reopened (Jira event), a nightly sweep for important issues with no movement in 14 days, or a button on the board |
| Start from facts | The board is built with plain code first, so the model starts from real cards, not a blank page |
| Tools | `read_issue`, `follow_lead`, `read_page`, `search_history`, `search_archive`, then `submit_findings`. All read-only |
| Budget | At most 8 tool calls; then the model must submit |
| Evidence checks | Every theory must cite cards on the board. Every quote must appear word for word in text a tool returned. A theory that blames a person is rejected. Failures go back to the model once, then are dropped |
| Fallback | Without a model (or if it fails), the rule-based theories are used, so an investigation always comes out |
| Human control | The agent never writes to Jira. People confirm or rule out theories, and only people close cases |
| Score | When a case is closed, Argus checks whether its theory matched the human verdict, and the archive shows the hit rate |

## What's in the app

| Where | What |
|---|---|
| Jira issue panel | What Argus found (or the top clue), lead counts, and **Open case file** for the full board |
| Full board | Argus's findings with cited evidence, the trail replay, follow leads, confirm or rule out theories, ask the Detective, close the case |
| Jira project page | **Cold Case Archive**: closed cases, searchable, with Argus's hit rate |
| Rovo agent | **Argus Detective**, with actions `get-investigation`, `start-investigation`, `mark-theory`, `gather-evidence`, `find-priors`, `close-case` |
| MCP server | `get-investigation`, `gather-evidence` and `find-priors` for any MCP client |
| Background | Jira trigger, daily scheduled sweep, and a queue consumer that runs investigations |

## Project layout

```
manifest.yml               Forge modules
src/evidence.js            Pure case-building logic (people, links, priors, clues, rule theories)
src/atlassian.js           Jira and Confluence REST calls
src/cases.js               Open, follow-lead, close and archive operations
src/agent/harness.js       The investigation loop, evidence checks and fallback
src/agent/tools.js         The agent's tools
src/agent/llm.js           Forge LLMs adapter (picks an available model at runtime)
src/agent/score.js         Did Argus call it?
src/investigations.js      Running, storing and reviewing investigations
src/index.js               Resolvers, Rovo actions, triggers and the queue consumer
static/board/              The React UI (Vite, React Flow, Framer Motion)
test/                      Node tests, with a scripted fake model and a fake Jira
scripts/make-mock.js       Regenerates the UI's preview data (runs the real harness)
scripts/seed-demo.js       Seeds a Jira project and Confluence space with the demo story
```

## Develop

```bash
npm install
npm --prefix static/board install
npm test
npm run mock
npm run dev:ui
```

The preview runs at http://localhost:5173 with mock data, no Jira needed. Views: `?view=board`, `?view=teaser`,
`?view=archive`, and `?view=board&fresh=1` to start without an investigation and try **Run Argus on this case**.

## Deploy

```bash
forge login
forge register
npm run build:ui
forge deploy
forge install --site <your-site>.atlassian.net --product jira
```

Forge LLMs must be available to the app for the agent to use a model. Without it, Argus still works and uses its
rule-based theories.

## Demo data

Create a Jira project (and optionally a Confluence space), then run this from your machine:

```bash
ATLASSIAN_SITE=<your-site>.atlassian.net ATLASSIAN_EMAIL=<you> ATLASSIAN_API_TOKEN=<token> JIRA_PROJECT=PAY CONFLUENCE_SPACE=PAY npm run seed
```

Add `-- --dry-run` to see the plan first. The last step reopens the main issue, so Argus on Watch investigates it.

## Known limits

- Background investigations run as the app, so findings can mention issues or pages that a given viewer can't open.
- Bitbucket pull requests are read as links; their diffs and comments are not read yet.

## License

All rights reserved by the entrant (see Codegeist rules on submission ownership).
Third-party: React Flow (MIT), Framer Motion (MIT), Special Elite font (Apache-2.0), Inter font (OFL-1.1).
