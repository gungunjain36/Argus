<img src="docs/brand/argus-logo.svg" alt="" width="72" height="72" />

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

## Watch the demo

[![Watch the 3-minute Argus demo on YouTube](docs/brand/demo-thumbnail.jpg)](https://youtu.be/zfNpJrrV_AU)

## Try it on your site

**[Install Argus on Jira and Confluence](https://developer.atlassian.com/console/install/218b6f1d-1120-4c0f-b8c2-b74a8419b322?signature=AYABeN9uWgxc5mMHIxoHbfapnHYAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB2poWkYxXDfs3J2%2BguB7TDQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDBG2PEJAh5O7U62pFAIBEIA7Gzt%2FTZ3%2FqYhV3CJOyq4XB%2B%2Ff3SYQtjIw8eo0DarFETXa5fLn8b2%2F7j7X5kTLVyeTSymAvjc%2Bd%2F0SPLcAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgH9aAaSNXPOyXQJAflkIJ5dAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMNClGL4BTDyJ2Qlp%2FAgEQgDtQIFSwXgw8UWXG%2FCY0I7CPGYF4JNmzSbiQbMxl0NHT0cc3yw1Caz%2Ba1G7dXKuD3iExSphiabU8ACnAiwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAYfhY3%2FuW0WzEmTRC3Sq5NAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxD473dhpFZFNgY5skCARCAO41b82dGR%2BSXDN4cMA62wYs7CYfsuIoeecCkKdpOJM%2BVqyzzGSGcaNyzOkGazBaf2WveWHzZzJM5uzJ%2FAgAAAAAMAAAQAAAAAAAAAAAAAAAAAPAC269yRx6u2B9lTAoYUgf%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLWteFsu3iUnA7lp8uYMKGqflwwcM2%2FReChzIln0DjCJaMBoi4JaFSP7LqzhD3JxkeFa8N4zP5bKL%2BnoKhy8TxXmy8%3D&product=jira&product=confluence)**

1. Open the link above, pick your Atlassian site and approve the install. It installs on Jira and Confluence:
   you use Argus in Jira, and it reads Confluence pages as evidence.
2. In Jira, open a project and choose **Argus** in the project sidebar, then **Load a demo case**. Argus creates a small
   realistic incident (a few issues and Confluence pages) and investigates it while you watch.
3. Or open any Jira issue and click **Argus** under the issue title to see its evidence board.

The evidence board and Argus on Watch work on any site. The **Argus Detective** chat agent needs Rovo turned on for the
site.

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
| Jira issue panel | What Argus found (or the top clue), **Before you close** (blockers, past reopens and matching warnings from the team's memory), and **Open case file** for the full board |
| Full board | Argus's findings with cited evidence, the trail replay, follow leads, confirm or rule out theories, ask the Detective, close the case |
| Jira project page | **Cold Case Archive**: closed cases, searchable, with Argus's hit rate |
| Rovo agent | **Argus Detective**, with actions `get-investigation`, `start-investigation`, `mark-theory`, `gather-evidence`, `find-priors`, `check-before-close`, `close-case` |
| MCP server | `get-investigation`, `gather-evidence`, `find-priors` and `check-before-close` for any MCP client, with a ready-made skill in [`skills/argus/SKILL.md`](skills/argus/SKILL.md) |
| Jira project page, demo | **Load a demo case**: seeds a realistic incident into the project and lets you watch Argus investigate it |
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

## Run it locally (no Jira needed)

```bash
npm install
npm --prefix static/board install
npm test
npm run mock
npm run dev:ui
```

The preview runs at http://localhost:5173 with mock data. Views: `?view=board`, `?view=teaser`, `?view=archive`,
`?view=board&fresh=1` to start without an investigation and try **Run Argus on this case**, and add `&fail=1` to
see how a failed run is reported. Add `&theme=dark` or `&theme=light` to check both Jira themes (by default the
preview follows your system).

### Hosted demo

`npm --prefix static/board run build:demo` builds the board into `static/board/demo/` in demo mode: it always runs on the
bundled sample data, even inside a frame, so it can be hosted as a static page. Views are picked with the link's `#`:
`#board`, `#teaser`, `#archive`, and `#board-fresh` to run Argus live from an empty notebook (add `-fail` to see a
failed run).

## Get it running on Jira

### 1. One-time setup

- Node.js 22 (the app runs on Forge's Node 22 runtime)
- A free Atlassian developer site with Jira and Confluence: https://go.atlassian.com/cloud-dev
  (use a test site, not a work site: Argus creates issues and comments)
- An Atlassian API token: https://id.atlassian.com/manage-profile/security/api-tokens
- The Forge CLI:

```bash
npm install -g @forge/cli
```

### 2. Install the code

```bash
git clone https://github.com/gungunjain36/Argus.git
cd Argus
npm install
npm --prefix static/board install
```

### 3. Register and deploy

```bash
forge login
forge register
forge lint
npm run build:ui
forge deploy
forge install --site <your-site>.atlassian.net --product jira
forge install --site <your-site>.atlassian.net --product confluence
```

`forge register` replaces the placeholder app id in `manifest.yml`. Commit that change: every deploy needs it.
Installing on Confluence lets Argus read pages.

### 4. Check the two optional platform features

- **Forge LLMs** (preview) powers Argus on Watch. If deploy or install complains about the `llm` module or
  "model not allowed", Forge LLMs is not available to the app yet. Argus still works without it, using its
  rule-based theories.
- **Rovo** powers the Argus Detective chat. If your site has no Rovo button, the board and the background agent
  still work; only the chat is missing.

### 5. Load the demo story

In Jira, create a project with the key `PAY`. In Confluence, create a space with the key `PAY`. Then:

```bash
ATLASSIAN_SITE=<your-site>.atlassian.net ATLASSIAN_EMAIL=<your-email> ATLASSIAN_API_TOKEN=<your-token> JIRA_PROJECT=PAY CONFLUENCE_SPACE=PAY npm run seed
```

Add `-- --dry-run` to see the plan first. The last step reopens the main issue. Within 3 to 5 minutes, open that
issue: the Argus panel should say "Argus investigated".

### 6. Troubleshooting

```bash
forge logs
```

Shows what the triggers, the queue consumer and the agent did. `forge tunnel` runs the functions locally while you
click around the site.

## Known limits

- **Permissions.** Background investigations run as the app, so before findings reach anyone they are checked
  against what that viewer can open. Restricted issues and pages are redacted: their cards, keys, titles, and any
  quote taken from them, even when the quote is cited against a card the viewer can see. What redaction can't
  catch is Argus describing a restricted page in its own words (in a summary, theory or step note) without naming
  or quoting it. Treat findings on sites with tight per-issue permissions with that in mind.
- **Pull requests.** Argus reads Bitbucket and GitHub pull requests (description, files changed, review comments),
  not the full diff. On the board, a pull request is read only when it is linked from an issue the viewer can open.
  Private repositories need a read-only token: `forge variables set --encrypt BITBUCKET_TOKEN <token>` (or
  `GITHUB_TOKEN`).
- **Confluence write scope.** `write:page:confluence` is requested only so the evaluation tooling can seed scenario
  pages. Argus itself never writes to Confluence.

## Contributing

Branches are named by type and purpose, from `main`:

| Prefix | For | Example |
|---|---|---|
| `feat/` | New features | `feat/bitbucket-evidence` |
| `fix/` | Bug fixes | `fix/forge-llm-model-name` |
| `chore/` | Upkeep: dependencies, config, tooling | `chore/update-forge-cli` |
| `docs/` | Documentation only | `docs/demo-video-script` |
| `test/` | Tests only | `test/seed-script-errors` |

Keep names short, lowercase and hyphenated. Open a pull request into `main`, and run `npm test` before you push.

## License

Copyright 2026 Gungun Jain. Licensed under the [Apache License, Version 2.0](LICENSE).
Third-party: React Flow (MIT), Framer Motion (MIT), Special Elite font (Apache-2.0), Inter font (OFL-1.1).
