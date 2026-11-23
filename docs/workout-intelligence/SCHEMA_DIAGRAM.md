# Schema diagram

Phase 2 tables. Empty. Not on the live default branch. The journal in `public.user_data` is unchanged.

```mermaid
flowchart TB
  users[public.users]
  claims[evidence.evidence_claims]
  sources[evidence.evidence_sources]
  regions[anatomy.anatomical_regions]
  structures[anatomy.anatomical_structures]
  muscles[anatomy.muscles]
  movements[biomechanics.movements]
  joints[biomechanics.joints]
  actions[biomechanics.joint_actions]
  families[exercise.exercises]
  variations[exercise.exercise_variations]
  versions[training_science.program_versions]
  sessions[training_science.program_sessions]
  prescribed[training_science.session_exercises]
  decisions[workout_intelligence.program_decisions]

  sources --- claims
  claims --- muscles
  regions --> structures
  regions --> muscles
  muscles --> structures
  regions --> joints
  joints --> actions
  movements --> actions
  muscles --> actions
  regions --> families
  families --> variations
  variations --> actions
  variations --> muscles
  variations --> movements
  users --> versions
  versions --> sessions
  sessions --> prescribed
  prescribed --> variations
  users --> decisions
  decisions --> claims
```

`claim_sources` links each claim to many sources. User-owned rows point at `users.id` from the session. Knowledge rows do not.
