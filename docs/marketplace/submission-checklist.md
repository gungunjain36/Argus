# Submitting Argus to the Marketplace

The Codegeist bonus counts an app that is published **or submitted for listing**: the review ticket link is enough. Reviews take time, so aim to submit about a week before the deadline (Dec 22, 12:00 PM PT).

## Steps marked [you] need your Atlassian identity or accounts

1. **[you] Create a Marketplace partner profile** at the Atlassian Marketplace (free). Use the same Atlassian account as `forge login`, or add that account to the partner.
2. **Deploy to production:** `forge deploy -e production`, then install it on a site to test (`forge install -e production`).
3. **[you] Turn on distribution** for the app in the developer console (Distribution, then sharing), and fill in the privacy and security details there. Copy answers from `data-and-security.md`.
4. **Host the legal pages** at public URLs. The simplest option is the GitHub repo, if it's public, or a GitHub Pages site. Fill in the brackets first:
   - `privacy-policy.md`
   - `terms-of-use.md`
5. **Screenshots** (at least 3, 1840×900 or as the form asks):
   - the board with the verdict bar and lit evidence
   - a replay in progress
   - the issue panel with "Before you close"
   - the Cold Case Archive with "Load a demo case"
   - Rovo chat with the Argus Detective
6. **Logo:** `static/icons/argus.svg`, exported to the required PNG sizes.
7. **[you] Create the listing** in the Marketplace partner portal, connect it to the Forge app, paste in `listing.md`, and submit for review.
8. **Copy the review ticket link** into the Devpost submission.

## Before the production deploy
- Decide about the evaluation web trigger (see `data-and-security.md`).
- Run `npm test` and `forge lint`.
- Check that `forge install --upgrade` was run, so existing installs get the latest version.
