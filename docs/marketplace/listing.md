# Argus: Marketplace listing draft

Fill in the bracketed parts. Character limits are the Marketplace's own; check them in the listing form, since they change.

## Name
Argus: AI investigator for Jira

## Tagline (short)
Stops Jira issues from coming back. Argus investigates reopened and stalled work, with proof.

## Summary (one paragraph)
When an issue is reopened or goes quiet, the context that would crack it is scattered across Jira, Confluence and pull requests. Argus brings it together on its own: it investigates in the background, ranks what most likely happened, cites the evidence for every claim, and suggests the next step. Before an issue is closed, it checks the team's memory for warnings, so the same mistake doesn't happen twice.

## Highlights (three, each with a screenshot)

1. **Answers with proof, not guesses**
   Argus investigates reopened and stalled issues on its own. Every theory cites real issues, pages and pull requests, and every quote is checked word for word against what Argus read.
   *Screenshot: the board with the verdict bar ("Argus's verdict", 85%) and the evidence lit up.*

2. **See everything connected, in ten seconds**
   The evidence board pins people, related tickets, Confluence pages, pull requests and similar past cases around the issue. Replay shows, step by step, what Argus read and why.
   *Screenshot: the full board mid-replay, with the trail drawn between cards.*

3. **Stops the same mistake twice**
   "Before you close" checks open blockers, past reopens, and warnings in postmortems and past cases, like "never remove the wrapper before SDK v5", and whether what they wait for is done.
   *Screenshot: the issue panel showing "Before you close: 3 things to check".*

## Full description

**The problem.** A "fixed" issue comes back. A priority issue sits quiet for weeks. The answer usually exists already: in a comment from three weeks ago, a postmortem, a pull request review, or a similar case someone solved last year. Nobody has time to piece it together, so teams re-investigate from zero and repeat old mistakes.

**What Argus does.**
- **Investigates on its own.** When an issue is reopened, or an important one goes quiet, Argus on Watch investigates in the background. You can also run it on any issue. Watch it work live on the board.
- **Proves its claims.** Argus reads issues, comments, Confluence pages and linked Bitbucket or GitHub pull requests. Each theory must cite cards on the board, each quote must match what it read, and theories that blame a person are rejected.
- **Asks what changed.** Argus looks at recently finished work in the project, linked or not, because problems usually start right after a change.
- **Checks before you close.** The issue panel flags open blockers, past reopens and matching warnings from the team's memory.
- **Remembers.** Close a case with a verdict and it joins the Cold Case Archive, which feeds the next investigation. Argus keeps score of how often it called it.
- **Talks it through.** The Argus Detective, a Rovo agent, answers questions about any case. Its tools are also available to any MCP client through the Atlassian Rovo MCP server.

**Built to be trusted.**
- **Permission-aware.** Everything a person sees is checked against what they can open. Restricted issues and pages are hidden, with no key, title or quote.
- **Read-only by default.** Argus never changes Jira on its own. People confirm theories and close cases.
- **Works without AI.** The board and the close check are plain rules. Without an AI model, investigations use rule-based theories and say so.
- **Runs on Atlassian.** Built on Forge, with data stored in Forge storage and AI from Forge LLMs. The only outside calls are to Bitbucket and GitHub, to read pull requests linked from your issues.

**Try it in a minute.** Open the Argus page in any Jira project and click **Load a demo case**. Argus files a realistic payments incident and investigates it while you watch.

## Categories
- Primary: Artificial intelligence
- Also: Software development, IT & helpdesk (check the current category list)

## Keywords
root cause analysis, incident, reopened issues, postmortem, AI agent, Rovo, MCP, evidence, investigation, knowledge

## Pricing
Free.

## Compatibility
Jira Cloud (required). Confluence Cloud (optional, lets Argus read pages). Rovo (optional, for the Argus Detective chat).

## Links (fill in)
- Documentation: the README on GitHub, or a docs page
- Privacy policy: `docs/marketplace/privacy-policy.md`, hosted at a public URL
- Terms of use: `docs/marketplace/terms-of-use.md`, hosted at a public URL
- Support: [support email or URL]
- Vendor: [your name or company]
