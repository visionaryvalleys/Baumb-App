# ADR 0001 — Next.js modular monolith

Date: 22 November 2026. Status: accepted for Phase 1.

## Decision

Workout intelligence is added as modules in this Next.js server. The phone UI stays the App Router. Authentication stays `getSessionUser()` and `baumb_session`.

## Context

The master specification describes React Native, Expo, and Express. This repository is Next.js 16 with route handlers and a Capacitor shell that loads the site. A second client would split the journal and the session.

## Consequences

Expo and Express are not introduced. New HTTP surface, when approved, is `/api/v1/workout-intelligence/` beside the existing routes.
