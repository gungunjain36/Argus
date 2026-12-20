# Argus: data and security answers

Draft answers for the Marketplace's data, privacy and security questions, taken from the code. Check each against the current form wording.

| Question | Answer |
|---|---|
| Where does the app run? | Entirely on Atlassian Forge. No vendor-hosted backend. |
| Does the app store data? | Yes, in Forge storage (key-value store) on the customer's site: investigations, closed case records, short-lived run markers. |
| Does it store personal data? | Yes: Atlassian account IDs, display names and avatar URLs of people involved in an investigated issue, and the account ID of whoever closes a case. |
| Does data leave Atlassian? | Only requests to `api.bitbucket.org` and `api.github.com`, to read pull requests linked from issues. The request names the repository and pull request from the link. Optional customer-configured read-only tokens are sent to those hosts. |
| Does it use AI? | Yes: Atlassian Forge LLMs, inside Atlassian's platform. No other AI provider. Without Forge LLMs, it falls back to rules. |
| Is customer data used to train models? | Argus does not train models. See Atlassian's Forge LLMs terms for how Atlassian handles model inputs. |
| Does it respect permissions? | Yes. Interactive reads run as the user. Background investigations run as the app, and everything shown to a person is first checked, as that person, against which issues and pages they can open; the rest is redacted. Pull requests can only be read in the board if linked from an issue the viewer can open. |
| Does it write to Jira? | Only on a person's explicit action: closing a case posts a comment and can create linked follow-up issues; "Load a demo case" creates demo issues as the person who clicks it. The background agent is read-only. |
| Scopes requested | `read:jira-work`, `write:jira-work`, `read:jira-user`, `search:confluence`, `read:page:confluence`, `write:page:confluence`, `read:space:confluence`, `storage:app`. Write scopes are for closing cases and loading the demo. |
| Data residency | Forge storage follows Atlassian's data residency for Forge apps. Confirm against the current Forge data residency docs. |
| Data deletion | Stored data is removed by Atlassian after uninstall, per Forge's policy. |
| Logging | Forge platform logs only. Argus logs operational messages, not issue content. |
| Developer-only endpoint | The manifest includes a web trigger used for evaluation in development. It answers only when an `ARGUS_EVAL_TOKEN` environment variable is set, and it is not set in production, so it returns 404 there. Consider removing it from the production build before listing. |
| Security contact | gungunjainxia@gmail.com |

## Before submitting: things to check or change
- **The evaluation web trigger:** remove it from the production manifest, or confirm it's acceptable as is (it's inert without the token).
- **Personal data reporting:** check Atlassian's current requirements for Forge apps that store account IDs, and whether closed accounts must be handled.
- **"Runs on Atlassian":** the app isn't eligible, because of the Bitbucket and GitHub egress. That's fine for listing, but say it plainly in the listing, as the draft does.
