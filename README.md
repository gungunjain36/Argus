# Case Files

**Every stuck ticket is a mystery. Case Files gives your team a detective.**

Open any Jira issue as a *case*. Case Files pins everything connected to it onto an evidence board:
- **Suspects:** the people involved
- **Witnesses:** related issues
- **Evidence:** pages and pull requests
- **Priors:** similar issues that were already solved

Red string ties each card to the case. The Detective, a Rovo agent, investigates with the app's own tools, ranks
theories, and closes the case with a verdict, follow-up issues, and an entry in the Cold Case Archive.

Built on Atlassian Forge for Codegeist 2026.

## What's in the app

| Where | What |
|---|---|
| Jira issue panel | A compact case file (top clue and lead counts) with **Open case file**, which opens the full board in a modal |
| Full board | Drag cards, follow leads, focus a clue, pin a theory, ask the Detective, close the case with a stamp |
| Jira project page | **Cold Case Archive** of closed cases, searchable, with any case reopenable |
| Rovo agent | **Case Files Detective**, with actions `gather-evidence`, `find-priors` and `close-case` |
| MCP server | `gather-evidence` and `find-priors`, exposed to any MCP client through the Atlassian MCP server |

The board is built with plain code, not an LLM, so it works on sites without Rovo. Rovo adds the Detective's
conversation, and the app says so clearly when Rovo isn't available.

## Project layout

```
manifest.yml            Forge modules: issue panel, project page, Rovo agent and actions, MCP
src/evidence.js         Pure case-building logic (people, links, priors, clues, theories)
src/atlassian.js        Jira and Confluence REST calls
src/cases.js            Open, follow-lead, close and archive operations, shared by the UI and the agent
src/index.js            Forge resolver and Rovo action handlers
static/board/           The React UI (Vite, React Flow, Framer Motion)
test/                   Node unit tests and a demo fixture
scripts/make-mock.js    Regenerates the UI's preview data from the fixture
```

## Develop

```powershell
npm install
npm --prefix static/board install
npm test                                   # unit tests
node scripts/make-mock.js                  # refresh preview data
npm run dev:ui                             # board preview at http://localhost:5173 (mock data, no Jira needed)
```

The preview has three views: `?view=board`, `?view=teaser` and `?view=archive`.

## Deploy

```powershell
forge login                                # once, with your Atlassian API token
forge register                             # once, replaces the placeholder app id in manifest.yml
npm run build:ui
forge deploy
forge install --site <your-site>.atlassian.net --product jira
```

## License

All rights reserved by the entrant (see Codegeist rules on submission ownership).
Third-party: React Flow (MIT), Framer Motion (MIT), Special Elite font (Apache-2.0), Inter font (OFL-1.1).
