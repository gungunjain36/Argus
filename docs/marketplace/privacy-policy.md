# Argus privacy policy

*Draft. Last updated [date]. Fill in the bracketed parts and have it reviewed before publishing.*

This policy explains what data the Argus app for Jira ("Argus", "the app") handles, where it goes, and how long it is kept. Argus is provided by [vendor name] ("we").

## The short version
- Argus runs on Atlassian Forge, inside Atlassian's cloud. We do not run our own servers and we cannot see your data.
- Argus reads your Jira issues and Confluence pages to investigate them, and stores its findings in Forge storage on your site.
- AI processing uses Atlassian's Forge LLMs. Argus does not send your data to any other AI provider.
- The only calls outside Atlassian go to Bitbucket and GitHub, to read pull requests linked from your issues.

## What Argus reads
When someone opens a case, or when Argus investigates in the background, it reads:
- **Jira issues:** summaries, descriptions, comments, links, status history, and the people involved (account ID, display name, avatar).
- **Confluence pages:** pages linked from issues or found by a search for the issue's keywords.
- **Pull requests:** linked from issues on Bitbucket or GitHub. Argus reads their title, description, changed file names with line counts, and review comments.

Reads made while someone uses the app run with that person's permissions. Background investigations run with the app's permissions; their results are filtered before anyone sees them, so people only see issues and pages they can open.

## What Argus stores, and where
In Forge storage, on your Atlassian site:
- **Investigations:** the theories, the evidence they cite (including short quotes), the steps Argus took, and the cards it found, such as issue keys, page titles and the names of people involved.
- **Closed cases:** the verdict a person wrote, the follow-up issues created, who closed the case (account ID) and when.
- **Run status:** short-lived markers while an investigation is in progress.

Argus does not store your Jira or Confluence content anywhere else.

## AI processing
Argus uses Atlassian's Forge LLMs to investigate. The issue text, page text and pull request details it reads are sent to the model through Forge, within Atlassian's platform. See Atlassian's documentation on Forge LLMs for how Atlassian handles that data. Without Forge LLMs, Argus uses rules only.

## Calls outside Atlassian
Argus calls `api.bitbucket.org` and `api.github.com` only to read pull requests whose links appear on your Jira issues. Each request names the repository and pull request from that link. If your admin configures a read-only token for private repositories, it is sent with those requests. No other data is sent.

## Retention and deletion
Investigations and closed cases are kept in Forge storage while the app is installed. Atlassian deletes an app's stored data after it is uninstalled, following Forge's data deletion policy. [Add any retention limit you choose to enforce.]

## Your rights
Because the data lives in your Atlassian site, your site admins control it. For questions or requests about personal data, contact [support email].

## Changes
We will update this page when Argus's data handling changes, and note the date above.

## Contact
[vendor name], [support email]
