# Argus: Devpost write-up draft

Category: **Apps for Software Teams**. Bonus prizes: **Best Agents** (Rovo agent and reusable actions), **Best app with MCP** (rovo:mcp tools plus an open-source SKILL.md), **Best Marketplace published app** (submitted for listing: ECOHELP-200506).

---

## Tagline
**Argus stops Jira issues from coming back.** It investigates reopened and stalled work on its own, proves every claim, and checks the team's memory before anything is closed.

## Inspiration
Every team has an issue that was "fixed", then came back. The knowledge to crack it usually already exists: a comment from three weeks ago ("started right after PR #482 merged"), a postmortem that said "never remove the retry wrapper before SDK v5", a review warning on the pull request, a similar case someone solved last year. It's scattered across Jira, Confluence and pull requests, and nobody has time to piece it together. So teams re-investigate from zero, and sometimes repeat the exact mistake the postmortem warned about.

Search finds documents. It doesn't find connections. And asking a chatbot gets a confident answer with no proof, that might quote things the reader isn't allowed to see. We wanted an investigator you can trust: one that does the legwork before anyone asks, shows its evidence, and never leaks.

## What it does
- **Argus on Watch investigates on its own.** When an issue is reopened, or an important issue goes quiet for two weeks, an AI agent investigates in the background. Anyone can also run it on any issue and **watch it work live**: cards light up as Argus reads them, new leads are pinned as it finds them, and a checklist grows step by step.
- **The evidence board shows everything connected in ten seconds.** The case sits in the middle; around it are the people involved, related tickets, Confluence pages and pull requests, and similar solved cases. The verdict bar on top gives the answer first: the most likely cause, how sure Argus is, and the evidence behind it. **Replay** walks you through what Argus read, hop by hop.
- **Every claim comes with proof.** Each theory must cite cards that are on the board. Each quote is checked word for word against what Argus actually read. Theories that blame a person are rejected. Failures go back to the model once, then are dropped.
- **It asks what changed.** Argus looks at recently finished work in the project, linked or not, because problems usually start right after a change. It treats guesses in comments as hypotheses, and prefers the theory that explains every symptom.
- **It reads pull requests,** not just their links: the description, the files changed and the review comments, from Bitbucket and GitHub.
- **Before you close, it checks the team's memory.** The issue panel flags open blockers, past reopens, and warnings in postmortems and past cases that match this issue, like *"never remove the wrapper before SDK v5"*, plus whether SDK v5 is actually done yet.
- **The Cold Case Archive remembers.** Close a case with a verdict and it feeds the next investigation. Argus keeps score of how often it called it.
- **Talk it through with the Argus Detective,** a Rovo agent. Its tools (get the investigation, gather evidence, find priors, check before closing, close the case) are reusable Rovo actions, and four of them are exposed to any MCP client through the Rovo MCP server, with a ready-made SKILL.md.
- **Try it in one click.** On a fresh site, the Argus page offers **Load a demo case**: it files a realistic payments incident into the project, then Argus investigates it while you watch.

## How we built it
- **Atlassian Forge**, end to end: a Custom UI issue panel and project page (React, React Flow, Framer Motion), resolvers, a Jira event trigger for reopens, a daily scheduled sweep for stalled issues, and an async queue consumer that runs investigations for up to 15 minutes.
- **Forge LLMs** power the agent: a bounded tool-using loop with at most 8 tool calls and seven read-only tools: read an issue, follow a lead, read a page, read a pull request, search history, check what changed, search the archive. A final `submit_findings` passes through evidence checks before anything is stored.
- **Facts first.** The board is built with plain code before the model starts, so the agent reasons from real cards, not a blank page. If the model is unavailable or fails, rule-based theories take over and the board says exactly why.
- **Permission safety.** Background runs read as the app, so everything a person receives (board, issue panel, Rovo, MCP) is first checked, as that person, against which issues and pages they can open. Restricted items are redacted everywhere, including inside internal card ids and quotes whose source was hidden. If the permission check fails, everything is hidden.
- **Rovo**: an agent with seven actions, and a `rovo:mcp` module exposing four of them.
- **Live progress.** Each step is written to Forge storage as it happens and the board polls it, so you watch the agent work rather than waiting on a spinner.
- **An evaluation harness** in development: eight seeded incidents with known root causes, run against the real model through a token-gated web trigger, scored for the right cause, the right citations and a sensible next step.

## Challenges we ran into
- **Trusting an AI's answer.** We made the model prove itself: card citations, word-for-word quote checks, a no-blame rule, and one chance to fix rejected findings.
- **Permission leaks hide in odd places.** Our first redaction passed every visible field, then our tests caught issue keys leaking through internal card ids, and later a quote taken from a hidden page but cited against a visible card. Each became a test.
- **The model trusted a teammate's guess.** In our evaluation, "emails not reaching Gmail" was blamed on a new template because a comment said so, while the real cause, an unlinked DNS migration finished the same day, went unseen. That led to the `what_changed` tool and the "test guesses, explain every symptom" rules.
- **Forge details.** Queue consumers must be plain functions with `@forge/events` v2 (every push was failing), Forge can't call Bitbucket from a Jira app (so pull requests are read through their REST APIs), and a full-screen modal hides Rovo chat (so the board closes itself when you ask the Detective).

## Accomplishments we're proud of
- **On eight seeded incidents with the real model, Argus put the right root cause first in 7 of 8, and cited the right evidence in 7 of 8.** Every run used the AI, and every quote passed the word-for-word check. *(One run of eight; we'd like more runs before calling it precise.)*
- It's **useful without AI**: the board, the close check and the archive all work on plain rules, on any site.
- It's **safe by design**: read-only background agent, viewer-level permissions on everything shown, no blame.
- The **experience**: answer first, evidence on the board, live investigation, replay, and a one-click demo.

## What we learned
- Agents get trustworthy when you check their work mechanically, not when you ask them nicely.
- Context is mostly about connections and timing: what changed just before, and what someone already wrote down.
- Evaluating with known answers changed our priorities: the biggest gain came from a new tool, not from prompt wording.

## What's next
- **Teamwork Graph**, once it's generally available, to find related work and people across tools.
- **More sources**: deployments, incidents in Jira Service Management, and chat threads.
- **Close check inside workflows,** so teams can choose to require it before an issue moves to Done.
- **A larger evaluation set**, run on every change.

## Built with
Atlassian Forge, Forge LLMs, Rovo (agent, actions, MCP), Jira and Confluence REST APIs, Forge storage, Forge async events, React, React Flow, Framer Motion, Vite, Node.js, Bitbucket and GitHub REST APIs.

## Try it
- **Installation link:** https://developer.atlassian.com/console/install/218b6f1d-1120-4c0f-b8c2-b74a8419b322?signature=AYABeN9uWgxc5mMHIxoHbfapnHYAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB2poWkYxXDfs3J2%2BguB7TDQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDBG2PEJAh5O7U62pFAIBEIA7Gzt%2FTZ3%2FqYhV3CJOyq4XB%2B%2Ff3SYQtjIw8eo0DarFETXa5fLn8b2%2F7j7X5kTLVyeTSymAvjc%2Bd%2F0SPLcAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgH9aAaSNXPOyXQJAflkIJ5dAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMNClGL4BTDyJ2Qlp%2FAgEQgDtQIFSwXgw8UWXG%2FCY0I7CPGYF4JNmzSbiQbMxl0NHT0cc3yw1Caz%2Ba1G7dXKuD3iExSphiabU8ACnAiwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAYfhY3%2FuW0WzEmTRC3Sq5NAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxD473dhpFZFNgY5skCARCAO41b82dGR%2BSXDN4cMA62wYs7CYfsuIoeecCkKdpOJM%2BVqyzzGSGcaNyzOkGazBaf2WveWHzZzJM5uzJ%2FAgAAAAAMAAAQAAAAAAAAAAAAAAAAAPAC269yRx6u2B9lTAoYUgf%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLWteFsu3iUnA7lp8uYMKGqflwwcM2%2FReChzIln0DjCJaMBoi4JaFSP7LqzhD3JxkeFa8N4zP5bKL%2BnoKhy8TxXmy8%3D&product=jira&product=confluence
  (installs on Jira and Confluence. This is a separate, unlisted copy of Argus for judging: the Marketplace submission turned off the original app's install link while it is in review)
- **Quick start:** install on Jira (and Confluence, to read pages), open any project, choose the **Argus** page, click **Load a demo case**, then **Open the case**.
- **Marketplace:** submitted for listing as "Argus: AI investigator for Jira". Review ticket: https://ecosystem.atlassian.net/servicedesk/customer/portal/34/ECOHELP-200506 (listing: https://marketplace.atlassian.com/apps/3251941689)
- **Repository:** https://github.com/gungunjain36/Argus
- **Demo video:** https://youtu.be/zfNpJrrV_AU
