# ADR 0003 — One progression implementation

Date: 22 November 2026. Status: accepted for Phase 1.

## Decision

Next-load and session-building rules stay in `src/calculations/workout.ts`. `src/engine/workout/` remains the typed boundary (`engineVersion`, `ruleVersion`, `inputHash`). Later programme and adaptation work calls those functions.

## Context

`suggestNextLoad`, `buildSplitSession`, and the engine tests already decide progression. A second implementation would disagree with the session screen.

## Consequences

Phase 1 does not add engine code. When rules change, the existing tests stay, and the rule version increments.
