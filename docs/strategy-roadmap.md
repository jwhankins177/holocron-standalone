# Holocron strategy roadmap
Approved 2026-12-14. Build a shared, local-first analytical system rather than ten isolated features.

## Release sequence
| Release | Scope | Acceptance criteria |
|---|---|---|
| 0.2.3 | Synergy engine, deck health, intelligent search | Explainable role evidence and pair reasons; dedup by gameplay identity; preserve original numeric score; Premier/owned filters; six deck health dimensions and effective cost curve. |
| 0.2.4 | Experimentation lab, probability simulator, tournament preparation | Immutable draft vs original, explicit save-as; seeded 10,000-trial opening/mulligan simulation with stated assumptions and exact probability cross-checks; combined allocation across selected decks, shortage report and printable checklist. |
| 0.2.5 | Automatic deck builder and smart purchase planner | Candidate generator uses selected leader/base, legal snapshot, repeated aspects, core copy limits, ownership, curve and playstyle; return explicit infeasibility rather than silently fill illegally; purchase list ranks shortage coverage, utility and known prices; unknown prices stay unknown. |
| 0.3.0 | Competitive meta dashboard and collection value history | Verify authorized data source and terms, timestamp events/results, distinguish archetype statistics from individual results; use normalized deck imports and owned matching. Persist daily price snapshots on the authenticated service with source timestamp, coverage, exact printing/finish and history independent of quantity changes; migration and backups tested. |

## Architecture
- `strategy-engine.ts` is the shared deterministic role, search, pair and health engine. Preserve `card-strength.ts` as the numeric baseline; don't conflate base card score and synergy.
- Reuse `printing-groups`, `premierCards`, `aspectPenalty`, `deckDemand`, `effectiveCollection`, `deckWarnings`, `formatIssues`, `acrossDeckShortages`, current price snapshot and deck versions. Avoid new databases for client-only features.
- Cache/index card facts by catalog revision. Score deck pairs only within relevant decks/candidate sets, never every pair at initial load. Run larger simulations in a worker or bounded chunks. Keep mobile UX usable.
- All heuristics are versioned and expose assumptions, evidence and coverage; unknown rules never imply no synergy. No win-rate promises. Existing user data and private access stay intact.
- Release gates: automated regression checks; app-shell compile without downloading artwork; Railway deployment health; verify mobile interaction and warm-cache deployment timing. External integrations require verified sources and safe failure behavior; do not fabricate tournament or pricing history.
- Each release increments semver, gets a dedicated PR, and preserves rollback paths. Do not merge a subsequent release before the prior main commit is verified. 
