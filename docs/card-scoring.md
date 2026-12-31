# Unit score engine v2.0

The signed standalone score is printed attack + health minus twice printed resource cost, minus one point per extra aspect icon, plus scored ability contributions. It is not a percentage, win-rate predictor, or actual off-aspect cost in a particular deck.

All numeric effect weights, token values and timing references live in `modern/lib/card-ability-buckets.ts`. For each independently scoped printed ability, the engine determines target, magnitude, direction, timing, conditional readiness and costs. Numeric effects are rounded to quarter points. Optional net-negative actions are skippable. Opponent benefits, Bounties and mandatory drawbacks are negative; unknown dependent effects are not counted in isolation.

- **Modeled:** the entire effect is recognized without an additional contextual factor or assumption. Timing and dictionary weights are still heuristics.
- **Estimated (~):** the entire effect receives a value, with explicit conditions, limited targets or mode assumptions.
- **Pending (?):** at least one printed rule has no numeric estimate; category tags are not invented points. The partial score is shown but not ranked.
- **Excluded (Data?/N/A):** reprints disagree on scoring inputs or the unit has no comparable body. These require catalog/manual review.

Ten categories cover combat, removal, board, cards, resources, tempo, protection, synergy, drawbacks and alternate mechanics. The unknown category is an audit fallback. Pending rules can have multiple tags; scored atoms are allocated to a single bucket so the numeric total adds up. Ranks are among units of the same printed cost, arena and coverage status. The deck-support adjustment is a separate conditional-eligibility reference based on main-deck copies and 12 cards seen (not board control, placement probability, or synergy inferred from popularity). It never alters standalone ranks.

Run `npm run audit:cards` after catalog updates to review coverage and exclusions. Run `npm run audit:cards -- --json` for the individual pending rules, then prioritize by bucket frequency. New rules automatically go through the same classifier and are flagged unless fully recognized. Catalog-wide CI verifies finite additive scores, reprint agreement and coverage/bucket consistency; focused tests cover signed effects, costs, token magnitudes and target access. This is a heuristic model, not a calibration against competitive outcomes. Do not interpret pending rules as neutral or use the lab alone to select a competitive deck. Leaders, bases, events and upgrades are outside the current standalone unit model.
