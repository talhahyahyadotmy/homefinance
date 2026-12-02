# Zaimu — Development Handover Protocol

Approved by product owner, 3 December 2026 MYT. GitHub main is authoritative SSOT; UI/UX working branch records evidence and dependencies until coordinated incorporation into main. Backend Development & Project Control chat is the single control point; no third coordination chat needed.

## Ownership
- Product Owner: priorities, business decisions, approval of cost, irreversible actions, Final UAT and real-data/go-live.
- Backend Development & Project Control: P0 sequencing, schema, financial formulas, APIs, security, backup, release and deployment coordination, authoritative tracker and decisions. Do not overwrite UI/UX work; use scoped batches/atomic ref checks.
- UI/UX & Design Studio: feature/ui-ux-v2, approved visual system, accessible components, actual contracts, responsive/frontend tests, PERF-05–08. No unilateral backend changes, production merge or real financial data. Record dependency IDs and propose next increment.
- Shared: contract verification, SIT, PERF-09, one consolidated Final UAT after all gates; RM0, no paid change without approval.

## At end of every development batch
1. Completed development: exact scope, commit/migration/deployment evidence.
2. Internal testing: actually executed tests, results and limitations; distinguish source assertions, SQL rollback, build READY and browser E2E.
3. Blockers and backend dependencies: ID, owner, next action; unresolved is not complete.
4. Update relevant SSOT, development tracker, testing register and decision log for approved decisions.
5. State next priority; if cross-chat action required, provide a ready-to-copy instruction with source contract links, dependency IDs and constraints. No redundant handover if no dependency. UI's next increment proposal returns to Project Control before execution.

## Parallel development and deploy discipline
Read current SSOT and branch head before changes. Main contract changes additive/versioned where feasible; do not overwrite divergent UI commits or merge main wholesale into UI. Copy only approved canonical migrations/files in coordinated integration; Preview migration histories may have different assigned timestamps, so verify names/definitions and never replay blindly. Use separate databases and credentials, synthetic fixtures with rollback. Batch changes and use one coordinated deployment per increment where feasible; verify quota/alias/build, no bypass, no automatic paid upgrade. Git pushes may independently trigger builds even without manual deployment. No claim of asynchronous chat coordination: owner copies the handover between chats.

## Release gates
Do not weaken Google/RLS/auth for performance. No per-module UAT, no real-data import until validated encrypted backup and restore, SIT, Final UAT and explicit owner approval. Follow security-gates.md. Never send secrets through chat/Git.
