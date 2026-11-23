# ADR 0005 — Feature flags defined, default off, not wired

Date: 22 November 2026. Status: accepted for Phase 1.

## Decision

Four flags are named: `workout_intelligence.knowledge_read`, `workout_intelligence.programme_draft`, `workout_intelligence.adaptation`, `workout_intelligence.ai_explanation`. Each defaults to off. Phase 1 does not create the flag table and does not branch the UI.

## Context

The specification requires every new capability to be switchable. The repository has no flag service. Wiring a flag with no behaviour behind it would touch screens this phase is not allowed to change.

## Consequences

Proposed routes answer 404 until a later phase stores the flag and turns it on for a chosen user. With the flags off, today's session, journal, and nutrition flows are the product.
