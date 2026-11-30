---
name: argus-jira-investigator
description: Investigate Jira issues with Argus through the Atlassian Rovo MCP server. Use when someone asks why a Jira issue keeps coming back, why it is stuck, what really happened on an issue, whether it happened before, or whether an issue is safe to close. Needs the Argus Forge app installed on the Jira site and the Rovo MCP server connected.
---

# Argus: Jira investigator

Argus is a Forge app for Jira. It investigates reopened and stalled issues, connecting the context scattered across Jira, Confluence and pull requests into a cited answer: what most likely happened, the evidence, and the next step. Through the Atlassian Rovo MCP server it gives you four read-only tools.

## Tools

| Tool | Use it when | Returns |
|---|---|---|
| `get-investigation` | Always first, for any issue key | Argus's latest investigation, if one exists: ranked theories with verified evidence and quotes, the next step, and the trail of what it read |
| `gather-evidence` | There is no investigation yet | The case file: people involved, related issues, linked pages and pull requests, similar solved issues, rule-based clues and theories |
| `find-priors` | The issue looks like it happened before | Similar solved issues, and closed Argus cases with the verdict a person wrote |
| `check-before-close` | Someone is about to close an issue, or asks if it is safe to | Open blockers and subtasks, a history of reopening, and warnings from pages and past cases that match the issue, with whether what they wait for is still open |

Every tool takes one input, `issueKey`, for example `PAY-311`. All of them run as the signed-in user, so they only see what that person can open in Jira and Confluence.

## How to investigate

1. Call `get-investigation` with the issue key.
   - If Argus already investigated, build on its findings. Its theories passed evidence checks: every cited card exists and every quote was matched word for word against what it read.
   - If it says an investigation is running, call `gather-evidence` meanwhile and say the full result is on its way.
2. With no investigation, call `gather-evidence` and reason over the case file yourself.
3. If the clues mention a similar past issue, or the issue was reopened, call `find-priors`.
4. Answer in this shape:
   - **What happened:** one or two sentences.
   - **Theories:** at most three, ranked, each with a confidence (high, medium or low) and the specific issue keys, pages, pull requests or quotes behind it.
   - **Next step:** one concrete action, and who should take it.

## Before closing an issue

Call `check-before-close`. If it reports anything, list it plainly and let the person decide. Never close or change an issue on their behalf: these tools are read-only, by design.

## Rules

- Cite what the tools returned. Never invent issue keys, people, pages or quotes. If the evidence is thin, say so.
- Never blame a person. People are involved, not at fault: the aim is to fix the system.
- Some results may say items are restricted. Do not guess what they contain.

## Setup

1. Install the Argus app on your Jira site (and on Confluence, so it can read pages).
2. Connect your MCP client to the Atlassian Rovo MCP server and sign in with your Atlassian account. The Argus tools appear next to Atlassian's own.
3. Add this skill to your agent. Then ask, for example: "Why does PAY-311 keep coming back?" or "Is PAY-305 safe to close?"
