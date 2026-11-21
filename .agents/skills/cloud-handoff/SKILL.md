---
name: cloud-handoff
description: Navigate Jon's cloud repositories, resume project work, and maintain accurate PR and release handoffs. Use for project selection, handoff updates, cloud setup references, or chat archive audits; not for unrelated questions.
---

# Cloud handoff

1. Identify the repository, branch, environment and task. Read the repository's AGENTS.md and docs/handoffs entry. Locate jonbali99dev/cloud-handbook and read PROJECTS.json plus the relevant overview only. Prefer connected tools; clone the private handbook when needed. Do not load unrelated personal topics.
2. Use exact owner/repo names. Slurps ops = jonbali99dev/slurpsupsydney; Studio = jonbali99dev/quiznight-platform; Overhead = jonbali99dev/Overhead. Haru and Finance use existing Sites IDs recorded in PROJECTS.json. A sidebar group, repository, cloud configuration and deployment are distinct.
3. Inspect local changes, current remote main and relevant open PRs. Preserve edits. Separate requested work, implemented branch work, merged work and verified production. A preview or merged PR alone does not prove production behavior or an applied migration.
4. Make the smallest coherent change and verify proportionately. Use existing project instructions and relevant technical skills. Record missing access and evidence; never infer live results from mocks.
5. Before pushing an application PR, state documentation impact. Update the repo-local handoff in that PR when behavior, contracts, architecture, access, deployment or next actions change. Update the handbook only when its overview, links, architecture/access map or outstanding work changes. State “No handbook change needed” with a reason for truly internal/no-impact changes; do not churn dates on every push.
6. While the PR is open, describe work as pending and link the PR. After merge, inspect the actual deployment and migration state before promoting claims to live. Link the application commit and handbook commit or PR. Separate repositories cannot be atomically committed; record a pending sync if one push fails.
7. Use the repository's established Git identity and verify commit attribution before publishing. If Vercel rejects author access, repair the identity/account connection; do not weaken deployment protection or rewrite history unasked.
8. Archive only after a sufficient durable handoff or explicitly retained counterpart exists. Record thread ID/source/host, reason and preserved location in the handbook's 00-organization/ARCHIVE-LOG.md. Compaction, age and idle state do not establish a context-limit failure. Before archiving, inspect running work and attached schedules: current Codex behavior can stop a chat and remove its scheduled task. Preserve unresolved work or obtain a decision when archival would stop a still-needed task.

Read 00-organization/REFERENCE-GUIDE.md for request examples and environment IDs; read PR-HANDBOOK-POLICY.md for documentation/release rules. When the handbook is inaccessible, finish independent work and report which update remains pending. This skill grants no new account access and does not create a background synchronization service.
