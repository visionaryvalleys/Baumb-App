# OSTIN Workout Intelligence Engine

## Master Product, Scientific, Data, Architecture, Reliability and Cursor Implementation Specification

**Document type:** Engineering implementation contract\
**Product:** OSTIN\
**Primary database:** Existing Neon PostgreSQL database\
**Current application context:** Existing React Native / Expo
application and its current backend, authentication, APIs, navigation,
state management and workout-tracking flows\
**AI provider:** Gemini may be used as an interpretation/orchestration
layer where appropriate; it is not the source of truth for anatomy,
biomechanics or training rules\
**Implementation approach:** Phased, auditable, additive and
production-oriented\
**Status:** Proposed target specification --- Cursor must audit the
repository and live schema before changing anything

------------------------------------------------------------------------

# 0. How Cursor must use this document

This document is the implementation contract for the OSTIN Workout
Intelligence Engine. It is not permission to rewrite the application,
replace the backend, discard existing logic, or execute a large
unreviewed migration.

Cursor must treat the requirements in this document as acceptance
criteria. It must not silently omit, simplify, rename, merge, or
reinterpret a requirement. If the current codebase conflicts with this
specification, Cursor must report the conflict and propose the smallest
safe reconciliation before implementation.

## 0.1 Mandatory operating rules for Cursor

1.  **Audit first. Do not code first.** Inspect the complete repository,
    current database schema, migrations, authentication model, API
    routes, background jobs, workout/session models, logging models,
    deployment configuration and tests.
2.  **Preserve working functionality.** Do not replace or break existing
    authentication, user profiles, workout logs, session tracking,
    nutrition tracking, navigation, state management, forms, APIs or
    business rules.
3.  **Use the existing Neon PostgreSQL database.** Do not create a
    second database or migrate to another provider unless the owner
    explicitly approves it.
4.  **Build additively.** Prefer new schemas/tables, versioned services
    and backward-compatible API changes. Do not destructively alter
    existing tables.
5.  **Do not assume the current schema.** Generate a schema inventory
    and map every proposed entity to existing tables before writing
    migrations.
6.  **No unreviewed production migration.** Generate migrations,
    validate them against a disposable/staging database, test rollback
    or forward-recovery, and obtain explicit approval before production
    execution.
7.  **Do not invent scientific facts.** AI-generated anatomy or training
    statements must remain unverified drafts until supported by approved
    evidence and reviewed.
8.  **Separate facts from recommendations.** Anatomy and biomechanics
    records are knowledge data; user-specific programme decisions are
    recommendations; workout logs are observed execution data.
9.  **Do not use an LLM for deterministic arithmetic.** Volume, load,
    rep, RIR, progression, recovery and constraint calculations must use
    tested code. An LLM may explain results or help classify ambiguous
    free text, subject to validation.
10. **Never let an LLM directly write arbitrary SQL or mutate production
    data.** All writes must pass typed application services, validation,
    permissions and audit logging.
11. **Design for graceful degradation.** If Gemini, a background worker,
    cache, or a non-critical dependency is unavailable, core workout
    logging and access to existing plans must continue.
12. **No promise of zero crashes.** Cursor must engineer for resilience
    and measurable reliability, then prove it through tests, load tests,
    observability and staged rollout. It must not claim "crash-proof"
    without evidence.
13. **Use feature flags.** Every new engine and user-facing capability
    must be independently switchable.
14. **Keep the user in control.** Users must be able to view, accept,
    reject or adjust AI-generated recommendations. Never silently
    overwrite a user's plan or logged performance.
15. **Document every decision.** Include architecture decisions, schema
    mapping, migrations, APIs, test evidence, known limitations and
    deployment/rollback instructions.

## 0.2 Required Cursor workflow

Cursor must work in these gates and stop after each gate for review:

  ---------------------------------------------------------------------------
  Gate                    Required output             Must stop for approval?
  ----------------------- --------------------------- -----------------------
  1\. Repository and      Architecture map, schema    Yes
  database audit          inventory, current-flow     
                          diagrams, risk register,    
                          gap analysis                

  2\. Target architecture Component design, data-flow Yes
                          diagrams, entity mapping,   
                          API contracts, reliability  
                          design                      

  3\. Data model and      Additive SQL migrations,    Yes
  migrations              constraints, indexes,       
                          rollback/forward-recovery   
                          plan                        

  4\. Scientific          Curated anatomy, joints,    Yes
  knowledge foundation    movements, muscle mechanics 
                          and evidence workflow       

  5\. Deterministic       Validated calculation       Yes
  engine foundation       libraries and unit tests    

  6\. Exercise            Exercise catalogue,         Yes
  intelligence            biomechanical mappings,     
                          constraints and validation  

  7\. Programme           Volume, frequency,          Yes
  intelligence            coverage, fatigue,          
                          progression and programme   
                          generation                  

  8\. Adaptive and        Observations, hypotheses,   Yes
  hypothesis engine       experiments, outcome        
                          evaluation and explanations 

  9\. Integration         Authenticated APIs,         Yes
                          existing app integration,   
                          feature flags and backward  
                          compatibility               

  10\. Verification and   Security, performance,      Yes
  release                 load, resilience,           
                          monitoring, staged rollout  
                          and runbooks                
  ---------------------------------------------------------------------------

Cursor must not proceed to the next gate until the current gate's
deliverables are complete and reviewed. The user may explicitly
authorize multiple gates in one instruction, but Cursor must still
produce the intermediate artifacts and validation results.

## 0.3 Definition of done

A phase is not complete because code compiles. It is complete only when:

-   Acceptance criteria are met.
-   Unit, integration, contract, migration and regression tests pass.
-   Scientific data has provenance and review status.
-   Security and authorization checks pass.
-   Performance is measured against declared targets.
-   Failure paths are tested.
-   Logs, metrics and traces are available.
-   Feature flags and rollback procedures work.
-   Documentation matches the implementation.
-   No unresolved critical or high-severity defect remains without
    explicit acceptance.

------------------------------------------------------------------------

# 1. Product vision and system boundaries

The OSTIN Workout Intelligence Engine is a scientific,
biomechanics-aware, user-adaptive system that helps users select,
understand, structure and adjust resistance-training programmes.

It must reason from:

-   The user's goals and training history.
-   Anatomical structures and muscle subdivisions.
-   Joint actions, movement planes and axes.
-   Muscle function and contraction mechanics.
-   Exercise execution and resistance profiles.
-   Exercise constraints, equipment and safety considerations.
-   Training volume, frequency, intensity, effort and recovery.
-   Actual logged performance over time.
-   Evidence quality and uncertainty.
-   User feedback, adherence and practical constraints.

The engine must produce explainable, measurable recommendations rather
than arbitrary workout lists.

## 1.1 What the engine is

It is a collection of cooperating services:

1.  Anatomical Knowledge Engine
2.  Joint and Movement Intelligence Engine
3.  Muscle Mechanics Engine
4.  Exercise Biomechanics Engine
5.  Training Science Engine
6.  Programme Intelligence Engine
7.  Scientific Hypothesis and Evaluation Engine
8.  Adaptive Workout Intelligence Engine
9.  Evidence and Knowledge Governance Layer
10. Reliability, Observability and Safety Layer

## 1.2 What the engine is not

-   It is not a chatbot that invents workout plans from a prompt.
-   It is not an unreviewed collection of AI-generated muscle facts.
-   It is not a medical diagnosis or rehabilitation system.
-   It must not claim to diagnose injury, disease, hormonal status or
    medical recovery.
-   It must not treat EMG amplitude as direct proof of long-term
    hypertrophy.
-   It must not assume that an exercise name uniquely determines muscle
    activation.
-   It must not infer that soreness equals growth or that absence of
    soreness means lack of stimulus.
-   It must not treat one workout or one weigh-in as conclusive evidence
    of progress.
-   It must not use an LLM as the sole authority for numerical
    calculations or safety validation.

## 1.3 Core architectural separation

Keep these domains separate:

  -----------------------------------------------------------------------
  Domain                  Stores                  Authority
  ----------------------- ----------------------- -----------------------
  Scientific knowledge    Muscles, joints,        Approved, versioned
                          movements, mechanics,   knowledge records
                          exercise mappings,      
                          evidence                

  User profile            Goals, experience,      Authenticated user
                          preferences, equipment, profile
                          limitations supplied by 
                          user                    

  Programme prescription  Planned sessions,       Versioned programme
                          exercises, sets, reps,  
                          effort targets and      
                          progression rules       

  Workout execution       What the user actually  User-entered or
                          performed: sets, load,  device-recorded logs
                          reps, RIR, timestamps   

  Decision intelligence   Why the system          Auditable decision
                          recommended or changed  records
                          something               

  AI interpretation       Natural-language        Untrusted until
                          explanations and        validated
                          structured              
                          interpretations         

  Operational telemetry   Latency, errors,        Monitoring platform
                          queues, resource use    
                          and service health      
  -----------------------------------------------------------------------

Do not store actual performed sets in programme prescription tables. Do
not store scientific facts inside user profile JSON. Do not store a
recommendation only in an LLM conversation transcript.

------------------------------------------------------------------------

# 2. Target architecture

## 2.1 Logical architecture

``` mermaid
flowchart TB
    APP[OSTIN Mobile App]
    API[Authenticated API Layer]
    AUTH[Existing Authentication and Authorization]
    PROFILE[User Profile and Constraints]
    ORCH[Workout Intelligence Orchestrator]

    subgraph KNOWLEDGE[Scientific Knowledge Layer]
      ANAT[Anatomical Knowledge Engine]
      MOVE[Joint and Movement Engine]
      MECH[Muscle Mechanics Engine]
      EXBIO[Exercise Biomechanics Engine]
      EVID[Evidence and Governance]
    end

    subgraph DECISION[Deterministic Decision Layer]
      TRAIN[Training Science Engine]
      PROGRAM[Programme Intelligence Engine]
      ADAPT[Adaptive Workout Engine]
      HYP[Hypothesis and Evaluation Engine]
    end

    LOGS[Workout Execution and History]
    DB[(Existing Neon PostgreSQL)]
    CACHE[Optional Cache]
    QUEUE[Background Job Queue]
    AI[Gemini / AI Explanation Adapter]
    OBS[Logs, Metrics, Traces, Alerts]

    APP --> API
    API --> AUTH
    AUTH --> PROFILE
    API --> ORCH
    ORCH --> KNOWLEDGE
    ORCH --> DECISION
    LOGS --> DB
    PROFILE --> DB
    KNOWLEDGE --> DB
    DECISION --> DB
    ORCH <--> DB
    ORCH <--> CACHE
    ORCH --> QUEUE
    QUEUE --> HYP
    ORCH --> AI
    AI --> ORCH
    API --> OBS
    ORCH --> OBS
    QUEUE --> OBS
```

## 2.2 Request-time flow

``` mermaid
sequenceDiagram
    participant U as User
    participant A as OSTIN App
    participant API as API Gateway
    participant O as Workout Orchestrator
    participant DB as Neon PostgreSQL
    participant E as Deterministic Engines
    participant AI as AI Explanation Adapter

    U->>A: Request workout or adjustment
    A->>API: Authenticated request + idempotency key
    API->>API: Validate identity, permissions and payload
    API->>O: Validated command
    O->>DB: Load profile, plan, history and knowledge versions
    DB-->>O: Versioned input data
    O->>E: Calculate eligibility, coverage, volume and progression
    E-->>O: Validated structured result
    O->>DB: Persist decision and audit snapshots
    O->>AI: Optional request for explanation using validated result
    AI-->>O: Structured explanation or controlled fallback
    O-->>API: Result + rationale + warnings + version identifiers
    API-->>A: Response
    A-->>U: Display recommendation for review
```

## 2.3 Deployment architecture

Cursor must first identify the existing deployment topology. The target
must fit the current platform rather than introduce infrastructure
without need.

Recommended logical deployment units:

-   API application: authenticated request handling and orchestration.
-   Worker process: asynchronous analysis, recalculation, imports and
    evidence processing.
-   PostgreSQL: Neon, existing primary database.
-   Cache: optional and introduced only where measurement demonstrates
    value.
-   Queue: durable queue for work that must survive process restarts.
-   AI provider adapter: isolated integration with timeouts, quotas and
    fallbacks.
-   Observability: structured logs, metrics, traces, error tracking and
    alerting.

Do not assume that a particular queue, cache or hosting product is
already installed. Audit the repository and deployment environment
first. Select technology based on current stack, operational burden,
cost and measured throughput.

## 2.4 Modular monolith before microservices

Unless the existing system already has independently deployed services
and operational capacity, implement the engines as well-separated
modules in the existing backend first.

Each engine must have:

-   A clear module boundary.
-   Typed input and output contracts.
-   No direct access to unrelated modules' internal tables.
-   Explicit dependencies.
-   Unit tests.
-   Versioned rules.
-   Structured errors.
-   Instrumentation.

Do not split into microservices merely because there are multiple
engines. A modular monolith reduces network hops, operational complexity
and distributed failure modes at the early stage. Extraction can occur
later when traffic, team structure or deployment needs justify it.

------------------------------------------------------------------------

# 3. Shared engineering standards

## 3.1 Technology and code standards

Cursor must discover and follow the existing language, framework,
package manager, linting and formatting conventions.

-   Use strict typing wherever supported.
-   Validate all API input at the boundary.
-   Use parameterized SQL or the project's established ORM/query
    builder.
-   Use transactions for multi-row state changes that must be atomic.
-   Keep business rules out of UI components.
-   Keep numerical calculations in tested domain modules.
-   Avoid circular module dependencies.
-   Use explicit enums or controlled lookup records for stable domain
    values.
-   Use UTC for persisted timestamps; preserve the user's IANA timezone
    for display and schedule interpretation.
-   Use decimal-safe numeric handling where precision matters. Do not
    use binary floating-point carelessly for values that must be exact.
-   Use deterministic sorting and stable tie-breakers in recommendation
    algorithms.
-   Make long-running work asynchronous.
-   Avoid unbounded loops, unbounded queries and unbounded result
    payloads.

## 3.2 API contract standards

Every new API must define:

-   Method and route.
-   Authentication requirement.
-   Authorization rule.
-   Request schema.
-   Response schema.
-   Validation errors.
-   Domain errors.
-   Idempotency behavior where applicable.
-   Pagination strategy where applicable.
-   Rate limit.
-   Timeout.
-   Audit event.
-   API version and deprecation strategy.

Do not expose internal database identifiers or sensitive implementation
details unnecessarily.

## 3.3 Error model

Use a consistent error envelope. Adapt names to the current API
convention, but preserve the semantics.

``` json
{
  "error": {
    "code": "INVALID_PROGRAMME_INPUT",
    "message": "The programme request contains an unsupported configuration.",
    "request_id": "server-generated-correlation-id",
    "retryable": false,
    "details": [
      {
        "field": "training_days",
        "reason": "Value must be within the supported range."
      }
    ]
  }
}
```

Never return stack traces, SQL errors, secrets, provider prompts or raw
internal exceptions to the client.

## 3.4 Versioning

Version independently:

-   Scientific knowledge dataset.
-   Evidence review state.
-   Exercise catalogue.
-   Training rules.
-   Programme generation algorithm.
-   Adaptive decision policy.
-   API contracts.
-   AI prompt templates and model configuration.

Every generated programme and adjustment must retain the versions used
to produce it.

------------------------------------------------------------------------

# 4. Engine 1 --- Anatomical Knowledge Engine

## 4.1 Purpose

Maintain a structured, reviewable anatomical knowledge base of skeletal
muscles, subdivisions, attachments, anatomical regions and related
structures.

The engine supplies validated anatomical facts to all downstream
engines. It must not generate anatomy facts on demand and treat them as
authoritative.

## 4.2 Required capabilities

-   Represent major skeletal muscles and meaningful subdivisions/heads.
-   Represent parent-child muscle relationships.
-   Represent origin and insertion attachments.
-   Represent attachment sites as structured anatomical structures, not
    only free text.
-   Represent anatomical regions.
-   Support aliases and common names.
-   Distinguish anatomical muscle entities from exercise labels.
-   Record source, confidence, review state and version.
-   Track updates without silently changing historical programme
    explanations.
-   Support left/right/bilateral applicability where relevant.
-   Support muscles with multiple heads or subdivisions.
-   Support muscles crossing multiple joints.
-   Support regional or functional subdivisions only where supported by
    credible anatomy literature.

## 4.3 Initial relational entities

Schema names are proposals. Cursor must map them to the existing schema
before creating anything.

### `anatomy.anatomical_regions`

Suggested fields:

-   `id` UUID primary key
-   `code` unique stable code
-   `name`
-   `parent_region_id` nullable self-reference
-   `description`
-   `status` (`draft`, `reviewed`, `approved`, `deprecated`)
-   `created_at`, `updated_at`

### `anatomy.anatomical_structures`

Represents bones, landmarks, connective structures and attachment sites.

-   `id`
-   `code`
-   `name`
-   `structure_type` (bone, landmark, tendon, fascia, ligament, other)
-   `region_id`
-   `parent_structure_id` nullable
-   `laterality` (left, right, bilateral, midline, not_applicable)
-   `description`
-   `status`
-   timestamps

### `anatomy.muscles`

-   `id`
-   `code` unique
-   `name`
-   `common_name` nullable
-   `parent_muscle_id` nullable self-reference
-   `region_id`
-   `muscle_type`
-   `laterality_support`
-   `description`
-   `status`
-   `knowledge_version`
-   timestamps

### `anatomy.muscle_attachments`

-   `id`
-   `muscle_id`
-   `structure_id`
-   `attachment_type` (`origin`, `insertion`, `shared`, `other`)
-   `attachment_detail`
-   `laterality`
-   `source_claim_id`
-   `review_status`
-   timestamps

### `anatomy.muscle_aliases`

-   `id`
-   `muscle_id`
-   `alias`
-   `language_code`
-   `alias_type` (common, abbreviation, regional, translation)
-   unique constraint on normalized alias and language where appropriate

### `anatomy.muscle_architecture`

-   `id`
-   `muscle_id`
-   `architecture_type` (parallel, fusiform, convergent, unipennate,
    bipennate, multipennate, circular, other)
-   `fascicle_orientation`
-   `physiological_cross_sectional_area` nullable
-   `fascicle_length` nullable
-   `sarcomere_or_architecture_notes`
-   `measurement_context`
-   `source_claim_id`
-   `review_status`

Do not populate numerical architecture fields without an appropriate
source and measurement context.

## 4.4 Data integrity

-   A muscle cannot be its own parent.
-   Parent-child links must not form cycles.
-   Attachments must reference valid structures.
-   Do not delete a muscle referenced by exercises or programmes;
    deprecate it.
-   Every approved anatomical record must have provenance.
-   Distinguish missing information from "not applicable".
-   Do not infer exact attachment detail from a generic exercise
    description.

## 4.5 Expected output

Given a muscle ID, return a structured record containing:

-   Canonical name and aliases.
-   Parent/subdivision hierarchy.
-   Anatomical region.
-   Attachments and laterality.
-   Known joint relationships.
-   Supported movement actions.
-   Source claims and review status.
-   Version and last-reviewed timestamp.

------------------------------------------------------------------------

# 5. Engine 2 --- Joint and Movement Intelligence Engine

## 5.1 Purpose

Represent human joint actions and classify movements using standard
anatomical and biomechanical terminology.

The engine must understand that an exercise is not itself a movement
category. An exercise may involve several joint actions, planes and
axes, with different roles and emphasis.

## 5.2 Movement categories

Support at minimum:

### Shoulder and upper limb

-   Flexion
-   Extension
-   Hyperextension where anatomically appropriate
-   Abduction
-   Adduction
-   Horizontal abduction
-   Horizontal adduction
-   Internal rotation
-   External rotation
-   Scapular protraction
-   Scapular retraction
-   Scapular elevation
-   Scapular depression
-   Scapular upward rotation
-   Scapular downward rotation
-   Elbow flexion
-   Elbow extension
-   Forearm pronation
-   Forearm supination
-   Wrist flexion
-   Wrist extension
-   Radial deviation
-   Ulnar deviation

### Hip and lower limb

-   Hip flexion
-   Hip extension
-   Hip abduction
-   Hip adduction
-   Hip internal rotation
-   Hip external rotation
-   Knee flexion
-   Knee extension
-   Ankle dorsiflexion
-   Ankle plantarflexion
-   Inversion
-   Eversion
-   Toe flexion and extension where supported

### Trunk and spine

-   Trunk flexion
-   Trunk extension
-   Lateral flexion
-   Rotation
-   Anti-extension
-   Anti-flexion
-   Anti-rotation
-   Anti-lateral-flexion

Anti-movement categories are useful programming labels; they must not be
incorrectly represented as ordinary joint rotations.

## 5.3 Planes and axes

Support:

-   Sagittal plane
-   Frontal/coronal plane
-   Transverse/horizontal plane
-   Longitudinal/vertical axis
-   Mediolateral axis
-   Anteroposterior axis

Store plane and axis as distinct entities. A movement may be
multi-planar; do not force every exercise into one exclusive plane.

## 5.4 Relational entities

### `biomechanics.movement_categories`

-   `id`
-   `code`
-   `name`
-   `family`
-   `description`
-   `status`

### `biomechanics.movements`

-   `id`
-   `code`
-   `name`
-   `joint_region`
-   `description`
-   `is_anti_movement`
-   `status`

### `biomechanics.movement_planes`

-   `id`
-   `code`
-   `name`
-   `description`

### `biomechanics.movement_axes`

-   `id`
-   `code`
-   `name`
-   `description`

### Bridge tables

-   `movement_category_members`
-   `movement_plane_associations`
-   `movement_axis_associations`
-   `movement_joint_actions`
-   `movement_aliases`

### `biomechanics.joints`

-   `id`
-   `code`
-   `name`
-   `joint_type`
-   `region_id`
-   `description`
-   `status`

### `biomechanics.joint_actions`

-   `id`
-   `joint_id`
-   `movement_id`
-   `action_name`
-   `action_direction`
-   `range_context`
-   `source_claim_id`
-   `review_status`

## 5.5 Movement mapping requirements

For each movement record:

-   Identify the joint or joints involved.
-   Identify the movement category.
-   Identify relevant plane(s) and axis/axes.
-   Identify whether the action is dynamic, isometric or an
    anti-movement demand.
-   Identify the likely range-of-motion context.
-   Record whether the action is primary, secondary or stabilising in a
    given exercise context.
-   Preserve uncertainty where movement mechanics depend on technique or
    anatomy.

## 5.6 Expected output

Given an exercise or movement, return all mapped joint actions, their
roles, planes, axes, relevant joints and evidence status. The engine
must support multi-joint and multi-planar movements.

------------------------------------------------------------------------

# 6. Engine 3 --- Muscle Mechanics Engine

## 6.1 Purpose

Describe how muscles contribute to joint actions and how mechanical
context affects their contribution.

## 6.2 Muscle functional roles

Support:

-   Agonist / prime mover
-   Antagonist
-   Synergist
-   Stabiliser
-   Assistant contributor
-   Neutraliser where relevant

Do not assume a muscle has one permanent role. Its role depends on the
task, joint position, movement phase, load direction and execution.

## 6.3 Contraction types

Support:

-   Concentric
-   Eccentric
-   Isometric

Allow exercise phases to be mapped separately. For example, a muscle may
act eccentrically during lowering and concentrically during lifting.

## 6.4 Mechanical concepts to represent

-   Muscle length and length-tension relationship.
-   Force-velocity relationship.
-   Moment arm.
-   Joint torque.
-   External resistance direction.
-   Internal muscle force direction.
-   Active and passive insufficiency where applicable.
-   Biarticular muscle behaviour.
-   Stability and co-contraction.
-   Range of motion.
-   Muscle architecture.
-   Resistance profile across the range.
-   Exercise execution and body-position dependence.

## 6.5 Relational entities

### `biomechanics.contraction_types`

-   `id`
-   `code`
-   `name`
-   `description`

### `biomechanics.muscle_movement_actions`

-   `id`
-   `muscle_id`
-   `joint_action_id`
-   `functional_role`
-   `contraction_type_id` nullable
-   `phase` nullable
-   `position_context`
-   `execution_context`
-   `source_claim_id`
-   `review_status`

### `biomechanics.muscle_contraction_capabilities`

-   `id`
-   `muscle_id`
-   `contraction_type_id`
-   `context`
-   `source_claim_id`
-   `review_status`

### `exercise.resistance_profiles`

-   `id`
-   `exercise_variation_id`
-   `external_resistance_type`
-   `resistance_direction`
-   `range_segment`
-   `relative_demand_description`
-   `quantitative_data` nullable JSONB with units and measurement method
-   `source_claim_id`
-   `review_status`

## 6.6 Important scientific safeguards

-   Do not equate EMG amplitude directly with hypertrophy.
-   Do not infer a muscle's precise contribution from an exercise name
    alone.
-   Do not treat a muscle as isolated merely because an exercise is
    marketed as an isolation exercise.
-   Do not assume a larger range of motion is always better for every
    user or every exercise.
-   Do not infer an individual's moment arm or muscle architecture
    without measured data.
-   Use "likely contributor", "primary intended target" or
    "context-dependent contribution" where certainty is limited.

------------------------------------------------------------------------

# 7. Engine 4 --- Exercise Biomechanics Engine

## 7.1 Purpose

Maintain a structured exercise catalogue and map each exercise variation
to the mechanics it actually creates.

Exercise records must distinguish the general exercise concept from a
specific execution variation.

## 7.2 Exercise data model

### `exercise.exercise_categories`

Examples: compound, isolation, bodyweight, machine, free-weight, cable,
mobility, conditioning. Categories may overlap; use controlled
multi-label associations rather than one oversimplified category.

### `exercise.equipment`

Examples: barbell, dumbbell, cable, selectorised machine, plate-loaded
machine, bench, rack, pull-up bar, resistance band, bodyweight.

### `exercise.exercises`

-   `id`
-   `code`
-   `name`
-   `description`
-   `primary_region_id`
-   `movement_intent`
-   `difficulty_level`
-   `status`
-   `knowledge_version`

### `exercise.exercise_variations`

-   `id`
-   `exercise_id`
-   `name`
-   `grip`
-   `stance`
-   `body_position`
-   `range_of_motion_notes`
-   `tempo_notes`
-   `execution_instructions`
-   `common_errors`
-   `status`

### `exercise.exercise_muscle_roles`

-   `id`
-   `exercise_variation_id`
-   `muscle_id`
-   `role`
-   `emphasis_level`
-   `phase`
-   `execution_context`
-   `source_claim_id`
-   `review_status`

### `exercise.exercise_joint_actions`

-   `id`
-   `exercise_variation_id`
-   `joint_action_id`
-   `role` (primary, secondary, stabilising)
-   `phase`
-   `range_context`
-   `source_claim_id`
-   `review_status`

### `exercise.exercise_movement_patterns`

-   `id`
-   `exercise_variation_id`
-   `movement_id`
-   `contribution_role`
-   `source_claim_id`
-   `review_status`

### `exercise.exercise_equipment`

-   `exercise_variation_id`
-   `equipment_id`
-   `is_required`
-   `is_optional`

### `exercise.exercise_constraints`

-   `id`
-   `exercise_variation_id`
-   `constraint_type`
-   `constraint_value`
-   `severity`
-   `explanation`
-   `source_claim_id`
-   `review_status`

### `exercise.exercise_safety_rules`

-   `id`
-   `exercise_variation_id`
-   `rule_code`
-   `rule_description`
-   `applicability`
-   `severity`
-   `review_status`
-   `source_claim_id`

Safety rules must be conservative and reviewed. They must not pretend to
diagnose a user's condition. For pain, injury, disease or medical
restrictions, the app should ask the user to follow qualified clinical
advice and avoid prescribing rehabilitation.

## 7.3 Exercise mapping requirements

Every approved exercise variation should have, where applicable:

-   Required and optional equipment.
-   Setup and execution instructions.
-   Primary and secondary movement patterns.
-   Joint actions and movement phases.
-   Primary intended target muscles and assisting muscles.
-   Stabilising demands.
-   Contraction type by phase where known.
-   Range-of-motion notes.
-   Resistance profile.
-   Technique variables that materially change mechanics.
-   Common execution errors.
-   Known constraints and safety notes.
-   Evidence links and confidence.
-   Review date and dataset version.

Not every field must be populated if evidence is unavailable. Missing
data must be explicit rather than fabricated.

## 7.4 Example mapping: close-grip lat pulldown

This is an illustrative mapping that must be reviewed against the actual
grip, equipment and execution.

-   Exercise family: vertical pulling.
-   Shoulder action: typically adduction and/or extension depending on
    torso angle, grip and elbow path.
-   Elbow action: flexion during the pull; controlled extension during
    return.
-   Scapular behaviour: movement and control vary with technique; do not
    force an oversimplified "retraction only" label.
-   Intended primary contributor: latissimus dorsi, with contribution
    from other shoulder extensors/adductors.
-   Elbow flexor contributors: biceps brachii, brachialis and
    brachioradialis, with contribution varying by grip and forearm
    position.
-   Trunk and scapular stabilisation: context-dependent.
-   Record grip width, handle, torso angle and elbow path as execution
    variables.

The engine must not assign a precise percentage contribution to each
muscle unless a suitable source and measurement method support it.

## 7.5 Exercise selection scoring

A deterministic exercise suitability score may consider:

-   Goal relevance.
-   Target muscle and movement coverage.
-   Equipment availability.
-   User skill and experience.
-   User preference.
-   Exercise history and tolerance.
-   Programme fatigue cost.
-   Redundancy with other selected exercises.
-   Constraints and safety exclusions.
-   Evidence confidence.

Safety exclusions are hard constraints, not merely negative score
weights. A high goal-relevance score must never override an applicable
hard exclusion.

------------------------------------------------------------------------

# 8. Engine 5 --- Training Science Engine

## 8.1 Purpose

Apply explicit, versioned training rules to user data and produce
reproducible training metrics.

The engine must distinguish general training principles from individual
response estimates.

## 8.2 Inputs

-   Training goal: lose fat, maintain, gain muscle or other supported
    goal.
-   Training experience and history.
-   Training days available.
-   Session duration.
-   Exercise performance history.
-   Sets, reps, load, RIR/RPE and rest where logged.
-   Recovery feedback.
-   Exercise tolerance and adherence.
-   Equipment access.
-   User preferences and constraints.
-   Programme version and rule version.

## 8.3 Core metrics

Implement and document at least:

-   Completed hard sets per muscle per week.
-   Direct versus indirect set exposure.
-   Weekly frequency per muscle and movement pattern.
-   Repetition exposure by exercise and muscle group.
-   Load and repetition trends.
-   Estimated strength trends, clearly labelled as estimates.
-   RIR/RPE trends.
-   Session volume and duration.
-   Performance consistency.
-   Adherence.
-   Exercise exposure and variation.
-   Recovery/readiness indicators from user-reported and performance
    data.
-   Programme coverage and redundancy.
-   Progression and regression events.

Do not treat all sets as equivalent. A set's contribution depends on
effort, exercise role, range, technique and muscle involvement. If a
fractional set-credit model is used, it must be versioned,
evidence-informed, explainable and calibrated rather than presented as
an objective biological truth.

## 8.4 Volume accounting

Store raw performed sets as the source data. Calculate derived volume
using a versioned policy.

A possible internal model:

-   Direct set: target muscle is a primary intended contributor.
-   Indirect set: target muscle contributes meaningfully but is not the
    primary target.
-   Stabilising exposure: track separately; do not automatically count
    as a full hypertrophy set.
-   Warm-up set: exclude from hard-set volume unless the user or policy
    explicitly classifies it otherwise.
-   Failed or incomplete set: retain as performance data; volume credit
    follows a documented rule.

If fractional set credits are introduced, store:

-   Credit value.
-   Rule version.
-   Muscle role.
-   Exercise variation.
-   Evidence rationale.
-   Calculation timestamp.

Never hard-code one universal fractional credit as a proven
physiological constant.

## 8.5 Intensity and effort

Support RIR and RPE as distinct but related user-facing measures.
Validate mappings and avoid false precision.

-   RIR is estimated repetitions remaining before task failure.
-   RPE is perceived exertion using the selected scale.
-   The app must make the scale clear.
-   If a user has not supplied effort data, do not invent it.
-   If estimated effort is inferred from performance, label it as
    estimated and show confidence.

## 8.6 Progression policy

Implement configurable progression strategies such as:

-   Double progression within a rep range.
-   Load increase after meeting a rep/effort criterion.
-   Rep increase while load is held.
-   Set increase only where justified by programme rules.
-   Technique or range-of-motion progression where relevant.
-   Deload or reduction when multiple signals support it.

Do not increase load solely because the user completed the top rep count
once. Consider technique, effort, consistency, pain reports, fatigue,
prior sessions and exercise-specific rules.

Every progression rule must specify:

-   Preconditions.
-   Required observations.
-   Decision threshold.
-   Action.
-   Maximum step size.
-   Cooldown or repeat guard.
-   Reversal condition.
-   Explanation.
-   Rule version.

## 8.7 Fatigue and recovery

Use multiple signals; never equate soreness with readiness.

Possible inputs:

-   Performance trend.
-   User-reported fatigue.
-   Sleep duration/quality if voluntarily connected or logged.
-   Session frequency.
-   Recent hard-set exposure.
-   Perceived effort drift.
-   Missed or shortened sessions.
-   Pain or discomfort reports.
-   Adherence and life constraints.

Use transparent categories such as normal, monitor, reduce demand and
user review required. Avoid pretending to calculate a precise biological
recovery percentage from sparse data.

## 8.8 Beginner, intermediate and advanced classification

Do not classify users only by calendar time in a gym. Use a transparent
combination of:

-   Training consistency.
-   Exercise familiarity.
-   Technical competence where observed or self-reported.
-   Training history.
-   Ability to recover from current workload.
-   Progression stability.
-   User-provided experience.

Keep classification confidence and allow user correction. Do not infer
advanced status merely from high loads.

------------------------------------------------------------------------

# 9. Engine 6 --- Programme Intelligence Engine

## 9.1 Purpose

Generate and validate programmes using movement coverage, muscle
coverage, training principles, user constraints and the user's actual
schedule.

The engine must generate programmes that are explainable and internally
consistent.

## 9.2 Required programme entities

### `training_science.program_templates`

-   `id`
-   `code`
-   `name`
-   `goal`
-   `experience_band`
-   `description`
-   `status`

### `training_science.program_versions`

-   `id`
-   `template_id`
-   `version_number`
-   `rules_version`
-   `knowledge_version`
-   `status` (draft, review, published, retired)
-   `published_at`
-   `created_at`

Published versions must be immutable. Create a new version for changes.

### `training_science.program_sessions`

-   `id`
-   `program_version_id`
-   `session_order`
-   `name`
-   `target_duration_minutes`
-   `focus`
-   `day_assignment` nullable

### `training_science.session_exercises`

-   `id`
-   `session_id`
-   `exercise_variation_id`
-   `exercise_order`
-   `sets_target`
-   `rep_min`
-   `rep_max`
-   `duration_seconds` nullable
-   `rest_seconds`
-   `rir_target` nullable
-   `rpe_target` nullable
-   `tempo` nullable
-   `notes`
-   `progression_rule_id` nullable

Do not put completed performance logs here. Link to the existing workout
execution domain.

### Additional derived/summary tables where justified

-   `training_science.programme_muscle_volume`
-   `training_science.programme_movement_coverage`
-   `training_science.programme_validation_results`
-   `training_science.progression_rules`

Use materialised or cached summaries only if justified by query
patterns. Preserve the underlying relational facts.

## 9.3 Programme-generation stages

1.  Validate user profile and request.
2.  Identify hard constraints and exclusions.
3.  Determine available training days and session duration.
4.  Select a suitable programme split.
5.  Establish target movement and muscle coverage.
6.  Select exercise candidates.
7.  Score exercise suitability.
8.  Remove unsafe or invalid candidates.
9.  Resolve redundancy and equipment conflicts.
10. Allocate sets, reps, rest and effort targets.
11. Check weekly volume and frequency.
12. Check recovery and session density.
13. Validate programme balance.
14. Generate explanation and alternatives.
15. Persist a draft programme and decision record.
16. Present to user for review.
17. Publish only after user acceptance or the product's explicit consent
    workflow.

## 9.4 Coverage checks

The programme validator must check:

-   Major muscle-group coverage appropriate to the goal.
-   Movement-pattern coverage.
-   Push/pull balance.
-   Upper/lower balance where relevant.
-   Knee-dominant and hip-dominant lower-body patterns.
-   Horizontal and vertical push/pull patterns.
-   Trunk function.
-   Exercise redundancy.
-   Equipment availability.
-   Weekly workload and session duration.
-   Rest/recovery spacing.
-   User constraints and preferences.

Do not force symmetry for its own sake. Coverage requirements must be
goal- and user-dependent.

## 9.5 Programme quality score

If a quality score is exposed, it must be decomposable. Possible
dimensions:

-   Constraint compliance.
-   Muscle coverage.
-   Movement coverage.
-   Volume suitability.
-   Recovery feasibility.
-   Equipment feasibility.
-   Preference match.
-   Exercise variety and redundancy.
-   Evidence confidence.
-   Schedule fit.

A single opaque score is not acceptable. Hard constraints must be
reported separately and cannot be offset by a high score elsewhere.

------------------------------------------------------------------------

# 10. Engine 7 --- Scientific Hypothesis and Evaluation Engine

## 10.1 Purpose

Make programme adaptation more scientific by recording observations,
competing explanations, predictions, interventions and outcomes.

This engine must not claim causation from uncontrolled or sparse user
data.

## 10.2 Scientific loop

``` mermaid
flowchart TD
    O[Observe performance, adherence and feedback]
    Q[Identify a specific question]
    H[Create competing hypotheses]
    P[Define measurable predictions]
    C[Check confounders and data quality]
    I[Choose a conservative intervention]
    M[Measure outcome over a defined window]
    E[Evaluate against prediction]
    D[Retain, revise or reject hypothesis]
    A[Update recommendation policy or user plan]

    O --> Q --> H --> P --> C --> I --> M --> E --> D --> A
    E -->|Insufficient evidence| O
```

## 10.3 Example

Observation: a user's repetitions at the same load have declined across
several comparable sessions.

Possible hypotheses:

-   Accumulated fatigue.
-   Poor sleep or reduced recovery.
-   Increased exercise difficulty due to technique or range changes.
-   Inconsistent rest periods.
-   Logging error.
-   Illness or external stress.
-   A programme workload that is currently too high.

The system must not immediately conclude that the programme is wrong. It
should assess data quality, ask for missing context where useful, and
choose a low-risk response.

## 10.4 Required entities

### `workout_intelligence.program_decisions`

-   `id`
-   `user_id`
-   `decision_type`
-   `decision_status`
-   `input_snapshot` JSONB
-   `output_snapshot` JSONB
-   `knowledge_version`
-   `algorithm_version`
-   `rule_version`
-   `created_at`

JSONB snapshots are point-in-time audit records, not substitutes for
relational entities.

### `workout_intelligence.decision_observations`

-   `id`
-   `decision_id`
-   `observation_type`
-   `observed_value`
-   `unit`
-   `observation_window_start`
-   `observation_window_end`
-   `data_quality`
-   `source`
-   `recorded_at`

### `workout_intelligence.decision_hypotheses`

-   `id`
-   `decision_id`
-   `hypothesis_text`
-   `hypothesis_type`
-   `prior_confidence`
-   `status`
-   `supporting_observations`
-   `contradicting_observations`
-   `created_at`

### `workout_intelligence.decision_experiments`

-   `id`
-   `decision_id`
-   `hypothesis_id`
-   `intervention`
-   `prediction`
-   `measurement_plan`
-   `start_at`
-   `end_at`
-   `status`

### `workout_intelligence.decision_outcomes`

-   `id`
-   `experiment_id`
-   `outcome_summary`
-   `measured_result`
-   `data_quality`
-   `evaluation`
-   `confidence_after`
-   `recorded_at`

### `workout_intelligence.decision_evidence`

-   `id`
-   `decision_id`
-   `claim_id`
-   `relevance`
-   `notes`

### `workout_intelligence.decision_alternatives`

-   `id`
-   `decision_id`
-   `alternative`
-   `expected_benefit`
-   `tradeoffs`
-   `selection_status`

### `workout_intelligence.scientific_review_history`

-   `id`
-   `record_type`
-   `record_id`
-   `reviewer_id`
-   `review_action`
-   `review_notes`
-   `reviewed_at`

## 10.5 Decision quality rules

-   Separate observed fact, inferred interpretation and proposed action.
-   Record confidence and data quality.
-   Record plausible alternatives.
-   Record confounders.
-   Avoid causal wording unless the evidence design supports it.
-   Use conservative interventions.
-   Do not run multiple simultaneous changes if the goal is to
    understand which change mattered.
-   Preserve previous programme versions and decisions.
-   Allow a hypothesis to remain inconclusive.
-   Never automatically promote an AI-generated hypothesis into a
    validated scientific claim.

------------------------------------------------------------------------

# 11. Engine 8 --- Adaptive Workout Intelligence Engine

## 11.1 Purpose

Adjust workout recommendations using a user's accumulated performance,
recovery indicators, adherence, preferences and programme context.

It must adapt gradually and explain why.

## 11.2 Inputs

-   Current programme version.
-   Completed and missed sessions.
-   Set-level logs.
-   Load, reps, duration, RIR/RPE.
-   Exercise substitutions.
-   User feedback and fatigue.
-   Pain/discomfort flags.
-   Schedule changes.
-   Equipment changes.
-   Recent programme changes.
-   Relevant nutrition or sleep signals only where the user has
    consented and the data is available.

## 11.3 Adaptation actions

-   Keep the plan unchanged.
-   Adjust target reps within an approved range.
-   Recommend a load adjustment.
-   Recommend a set adjustment.
-   Suggest a rest-period change.
-   Substitute an exercise with a biomechanically appropriate
    alternative.
-   Reduce session demand.
-   Suggest a recovery-focused session.
-   Ask the user for more information.
-   Escalate to user review or professional advice where appropriate.

Do not automatically change the whole programme in response to one poor
session.

## 11.4 Adaptation safeguards

-   Hard safety and user constraints take priority.
-   No progression when required data is missing.
-   No automatic increase in workload from a single high-performance
    session.
-   Avoid oscillation: include minimum observation windows, cooldown
    periods and change limits.
-   Keep a record of previous values and the reason for every change.
-   Permit user rejection and reversal.
-   Do not interpret pain as ordinary fatigue.
-   If the user reports sharp, severe, worsening or persistent pain,
    stop the affected recommendation flow and provide conservative
    guidance to discontinue the provoking movement and seek qualified
    medical advice as appropriate.
-   Do not diagnose an injury.

## 11.5 Output contract

Every adaptation result should include:

-   Recommended action.
-   Current value and proposed value.
-   Reason.
-   Evidence/observations used.
-   Confidence and data quality.
-   Warnings or missing data.
-   Whether user approval is required.
-   Algorithm/rule version.
-   Decision ID.

------------------------------------------------------------------------

# 12. Evidence and Scientific Knowledge Governance

## 12.1 Purpose

Maintain provenance and reviewability for scientific claims.

A database row is not scientifically valid merely because it exists.

## 12.2 Entities

### `evidence.evidence_sources`

-   `id`
-   `source_type` (textbook, peer-reviewed article, systematic review,
    meta-analysis, consensus statement, official reference, other)
-   `title`
-   `authors`
-   `publication_year`
-   `journal_or_publisher`
-   `doi`
-   `url`
-   `accessed_at`
-   `source_quality`
-   `notes`
-   `created_at`

### `evidence.evidence_claims`

-   `id`
-   `claim_code`
-   `claim_text`
-   `claim_type`
-   `population_context`
-   `measurement_method`
-   `limitations`
-   `confidence_level`
-   `review_status` (draft, submitted, approved, rejected, retired)
-   `reviewed_by`
-   `reviewed_at`
-   `valid_from`
-   `valid_until`
-   `knowledge_version`

### `evidence.claim_sources`

Many-to-many bridge:

-   `claim_id`
-   `source_id`
-   `support_type` (supports, contradicts, qualifies, background)
-   `notes`
-   `specific_location` (page, table, figure or section where available)

### Claim associations

-   `evidence.claim_muscles`
-   `evidence.claim_joints`
-   `evidence.claim_movements`
-   `evidence.claim_exercises`
-   `evidence.claim_programming_principles`

This supports multiple sources per claim. Do not rely on one `source_id`
column on the claim itself.

## 12.3 Evidence standards

-   Prefer systematic reviews, meta-analyses, consensus statements and
    high-quality primary research appropriate to the claim.
-   Use anatomy textbooks and reputable anatomical references for
    structural anatomy.
-   Distinguish acute mechanistic evidence from longitudinal training
    outcomes.
-   Distinguish association from causation.
-   Record population and context.
-   Record contradictions and limitations.
-   Record when evidence is indirect.
-   Never represent a single study as universal consensus.
-   Keep review date and version.
-   Make evidence claims traceable from user-facing recommendations.

## 12.4 AI and knowledge governance

AI may:

-   Summarise an approved claim.
-   Explain a calculation.
-   Suggest candidate claims for human review.
-   Identify possible inconsistencies.
-   Convert a reviewed claim into user-friendly language.

AI may not:

-   Approve its own scientific claims.
-   Change approved anatomical records without review.
-   invent references or DOI values.
-   turn uncertain mappings into definitive statements.
-   silently alter published programme versions.
-   write directly to production knowledge tables outside validated
    services.

------------------------------------------------------------------------

# 13. Database architecture and relational design

## 13.1 Schema boundaries

Suggested PostgreSQL schemas:

-   `anatomy`
-   `biomechanics`
-   `exercise`
-   `evidence`
-   `training_science`
-   `workout_intelligence`

These are logical boundaries, not a requirement to split databases.

## 13.2 Cross-cutting database requirements

-   UUID primary keys or the existing project-standard key type.
-   Foreign keys for relational integrity.
-   Unique constraints for stable codes and natural keys.
-   Check constraints for valid numeric ranges and controlled values.
-   Index foreign keys used in joins.
-   Index user-owned records by `(user_id, created_at)` or the actual
    query pattern.
-   Composite indexes based on measured query plans.
-   Avoid indexing every column.
-   Use `timestamptz` for timestamps.
-   Use explicit units in column names or associated unit fields.
-   Avoid ambiguous fields such as `weight`, `duration` or `value`
    without units.
-   Use `numeric` where decimal precision is required.
-   Use JSONB only for flexible snapshots or genuinely variable
    structured data.
-   Do not put core relationships into JSONB arrays.
-   Use soft deactivation for reference data used by historical records.
-   Define retention and archival rules.
-   Avoid unbounded cascade deletes.
-   Add tenant/user ownership to private records and enforce
    authorization.

## 13.3 Row-level security and ownership

Cursor must inspect the current authentication implementation and
determine whether authorization is enforced in the application, database
or both.

For user-owned records:

-   Every read must be scoped to the authenticated user or an explicitly
    authorized role.
-   Every write must verify ownership.
-   Never trust `user_id` supplied by the client.
-   If PostgreSQL RLS is used, validate connection pooling/session
    context carefully.
-   Do not assume a connection-level identity survives pooled
    connections safely.
-   Test cross-user access attempts.
-   Scientific reference tables may be readable by all authenticated
    users but writable only by approved administrative roles.

## 13.4 Data lifecycle and immutability

-   Published programme versions are immutable.
-   Historical decisions retain the knowledge and algorithm versions
    used.
-   User logs should not be silently rewritten by recalculation.
-   Derived metrics may be recalculated with a new version, but retain
    the calculation version and timestamp.
-   Deactivate rather than delete scientific reference entities with
    historical references.
-   Maintain an audit trail for administrative edits.

## 13.5 Migration safety

Every migration must include:

-   Purpose and affected objects.
-   Preconditions.
-   Forward migration.
-   Rollback or documented forward-recovery plan.
-   Data backfill strategy.
-   Locking and downtime analysis.
-   Index creation strategy appropriate to production size.
-   Verification queries.
-   Staging test results.
-   Compatibility notes for old and new application versions.

For large tables, avoid long blocking migrations. Consider
expand-and-contract:

1.  Add nullable columns/tables.
2.  Deploy code that can read old and new shapes.
3.  Backfill in bounded batches.
4.  Validate.
5.  Switch reads/writes.
6.  Add stricter constraints after validation.
7.  Remove obsolete structures only in a separately approved migration.

------------------------------------------------------------------------

# 14. Existing workout execution integration

The new engine must integrate with the existing workout logging model
rather than replace it.

Cursor must locate the existing entities for:

-   Workout/session records.
-   Exercise instances within a session.
-   Performed sets.
-   Load/weight.
-   Repetitions.
-   Duration.
-   RIR/RPE.
-   Rest periods if logged.
-   Exercise substitutions.
-   Session completion and abandonment.
-   User feedback and fatigue.

Map these existing entities to the new intelligence domain.

If the existing execution schema is incomplete, propose additive
extensions. Do not create duplicate competing workout-log tables without
a clear migration and reconciliation plan.

The execution record is the source of truth for what the user did. The
programme prescription is the source of truth for what was planned.

------------------------------------------------------------------------

# 15. API and service boundaries

The exact routes must follow the current API conventions. The following
are logical capabilities, not permission to create duplicate routes.

## 15.1 Knowledge APIs

-   Read approved muscle catalogue.
-   Read muscle detail and subdivisions.
-   Read movement catalogue.
-   Read joint action detail.
-   Read approved exercise catalogue and variations.
-   Read evidence/provenance where appropriate.

Administrative write endpoints must be separately authorized.

## 15.2 Programme APIs

-   Create programme draft.
-   Validate programme draft.
-   Retrieve programme and version.
-   Accept or reject programme.
-   Replace an exercise with an eligible alternative.
-   Retrieve programme coverage and rationale.
-   Retire a programme version without deleting history.

## 15.3 Adaptation APIs

-   Request a workout recommendation.
-   Submit session completion.
-   Request a post-session analysis.
-   Retrieve a decision explanation.
-   Accept/reject an adjustment.
-   Submit feedback or correction.

## 15.4 Administrative APIs

-   Submit a scientific claim for review.
-   Approve/reject a claim.
-   Publish a knowledge version.
-   Import a reviewed exercise catalogue.
-   View data-quality and provenance reports.

All administrative actions require explicit roles, audit records and
validation.

------------------------------------------------------------------------

# 16. AI integration contract

## 16.1 AI's role

Gemini or another approved model is an optional language and
interpretation component. It is not the calculation engine and not the
scientific database.

Use AI for:

-   Explaining validated recommendations in natural language.
-   Summarising a user's free-text feedback into a structured draft.
-   Suggesting clarifying questions.
-   Producing localized wording.
-   Helping administrators review candidate mappings, with human
    approval.

Use deterministic services for:

-   Volume calculations.
-   Exercise eligibility.
-   Constraint enforcement.
-   Movement coverage.
-   Set/rep/load progression.
-   Programme validation.
-   Numeric comparisons.
-   Decision persistence.
-   Authorization.

## 16.2 Structured output

AI responses must use a strict schema. Validate all fields before use.

Example:

``` json
{
  "summary": "A concise explanation based only on the validated decision.",
  "reasons": [
    {
      "code": "PERFORMANCE_TREND",
      "explanation": "The last several comparable sessions show a decline."
    }
  ],
  "uncertainties": [
    "Sleep data was not available."
  ],
  "user_questions": [],
  "language": "en"
}
```

Reject malformed, unsupported or unexpected fields. Never let model
output alter a numeric target unless a deterministic rule has
independently validated that target.

## 16.3 Prompt and provider controls

-   Store prompt-template version.
-   Store model/provider identifier and relevant configuration.
-   Apply strict timeouts.
-   Apply retry limits with exponential backoff and jitter.
-   Do not retry non-retryable validation failures.
-   Enforce per-user and global quotas.
-   Apply circuit breakers.
-   Redact personal data not required for the task.
-   Never send authentication secrets or unrelated user data.
-   Do not log raw sensitive prompts by default.
-   Treat model output as untrusted input.
-   Provide a non-AI fallback explanation when the provider is
    unavailable.

## 16.4 Token and cost efficiency

-   Send only the minimal structured context required.
-   Do not resend the entire workout history for every request.
-   Use deterministic summaries and bounded context windows.
-   Cache safe, non-user-specific knowledge lookups.
-   Do not cache private recommendations across users.
-   Avoid repeated calls when the same input and algorithm version
    already have a valid result.
-   Record provider usage and cost by feature.
-   Keep user-facing latency independent of non-critical AI explanation
    calls where possible.

------------------------------------------------------------------------

# 17. Reliability, scalability and crash resistance

The system must be designed to remain responsive and recoverable under
high concurrency. "Large numbers of users" must be translated into
measurable capacity targets before release.

## 17.1 Capacity planning

Cursor must ask the owner to approve initial expected scale, or propose
a documented baseline if not supplied:

-   Monthly active users.
-   Peak concurrent active users.
-   Peak API requests per second.
-   Workout-generation requests per second.
-   Background jobs per minute.
-   Expected database size and growth.
-   Expected AI requests per minute.
-   Geographic distribution.
-   Budget and hosting constraints.

Do not invent a production capacity claim. Run load tests at agreed
targets and report actual results.

## 17.2 Reliability requirements

-   Stateless API instances where possible.
-   Bounded request timeouts.
-   Database connection pooling configured for Neon and the actual
    runtime.
-   Query timeouts for expensive operations.
-   Transaction boundaries kept short.
-   Bounded concurrency for expensive calculations.
-   Durable queue for asynchronous tasks.
-   Idempotency keys for retryable commands.
-   Exponential backoff with jitter.
-   Circuit breakers for external dependencies.
-   Bulkheads so AI/provider failure cannot exhaust core API resources.
-   Graceful shutdown and worker draining.
-   Health checks and readiness checks.
-   Rate limits and abuse protection.
-   Backpressure when queue depth or provider quota is high.
-   No unbounded in-memory queues.
-   No unbounded result sets.
-   No synchronous dependency on AI for basic workout logging.

## 17.3 Suggested initial service objectives

These are proposed starting targets, not claims about current
performance. Cursor must measure and adjust based on infrastructure and
budget.

  -----------------------------------------------------------------------
  Measure                             Initial target
  ----------------------------------- -----------------------------------
  Core API availability               99.9% monthly target after
                                      production baseline

  Simple read API latency             p95 under 300 ms, excluding
                                      client/network latency

  Deterministic workout calculation   p95 under 1.5 seconds for
                                      normal-sized requests

  AI explanation                      Asynchronous or separately timed;
                                      must not block core logging

  API error rate                      Under 1% excluding expected client
                                      validation errors

  Queue processing                    Bounded, observable and recoverable
                                      after worker restart

  Data integrity                      No acknowledged write silently lost

  Cross-user data leakage             Zero tolerated
  -----------------------------------------------------------------------

Targets must be adjusted through measured load tests, not wishful
assumptions.

## 17.4 Database performance

-   Inspect slow query logs and `EXPLAIN (ANALYZE, BUFFERS)` for
    important queries.
-   Use keyset pagination for large histories where suitable.
-   Avoid N+1 queries.
-   Fetch only required columns.
-   Avoid loading the entire exercise catalogue for every request.
-   Use appropriate indexes based on actual filters and joins.
-   Keep transactions short.
-   Avoid long-running locks.
-   Monitor connection saturation, query latency, deadlocks and pool
    wait time.
-   Use bounded batch sizes for backfills and recalculation.
-   Consider read replicas or caching only after identifying the
    bottleneck and confirming platform support.

## 17.5 Queue reliability

For every asynchronous job:

-   Unique job ID.
-   Idempotent handler.
-   Retry policy.
-   Maximum attempt count.
-   Dead-letter handling.
-   Failure reason.
-   Created/started/completed timestamps.
-   Queue wait and execution metrics.
-   Safe replay procedure.
-   Job version.
-   User/tenant ownership where applicable.

A worker crash must not cause duplicate programme publication or
duplicate decision writes.

## 17.6 Failure-mode behaviour

  -----------------------------------------------------------------------
  Failure                             Required behaviour
  ----------------------------------- -----------------------------------
  Gemini unavailable                  Core workout logging and
                                      deterministic calculations
                                      continue; use fallback explanation

  Queue unavailable                   Reject or defer async work clearly;
                                      do not silently lose it

  Database unavailable                Return controlled retryable error;
                                      do not claim a write succeeded

  Cache unavailable                   Fall back to database with
                                      protective limits

  Malformed AI response               Reject response; use deterministic
                                      fallback

  Duplicate client retry              Idempotency prevents duplicate
                                      mutation

  Worker restarts mid-job             Job safely retries or resumes

  Partial data                        Mark missing data; do not invent
                                      values

  High load                           Apply backpressure/rate limits;
                                      preserve core flows

  New engine disabled                 Existing app behaviour remains
                                      available
  -----------------------------------------------------------------------

------------------------------------------------------------------------

# 18. Security and privacy

-   All user-specific endpoints require authentication.
-   Authorization must be enforced server-side.
-   Never trust client-supplied user IDs.
-   Use least-privilege database roles.
-   Keep secrets in environment/secret management, never source control.
-   Validate and sanitize user input.
-   Protect against SQL injection, IDOR, mass assignment and insecure
    direct object references.
-   Rate-limit expensive and abuse-prone endpoints.
-   Restrict administrative knowledge editing.
-   Audit administrative and user-impacting programme changes.
-   Minimise personal data sent to AI providers.
-   Document provider data handling and user consent.
-   Encrypt traffic in transit and use provider-supported encryption at
    rest.
-   Define retention and deletion workflows consistent with the
    product's privacy commitments.
-   Do not log sensitive user information unnecessarily.
-   Test that one user cannot access another user's programmes,
    decisions, logs or profile data.

------------------------------------------------------------------------

# 19. Observability and operations

## 19.1 Required telemetry

Structured logs should include:

-   Timestamp.
-   Severity.
-   Service/module.
-   Request ID.
-   Trace ID.
-   User ID in a privacy-safe form where permitted.
-   Decision ID.
-   Algorithm/rule version.
-   Duration.
-   Outcome.
-   Error code.

Metrics should include:

-   Request rate.
-   Error rate.
-   p50/p95/p99 latency.
-   Database pool utilisation.
-   Query latency.
-   Queue depth and age.
-   Job retry and dead-letter counts.
-   AI request rate, latency, errors and cost.
-   Programme-generation latency.
-   Adaptation decision rate.
-   Validation rejection rate.
-   Feature-flag exposure.
-   Mobile crash/error rate.

Do not put personal free-text or full workout histories in metric
labels.

## 19.2 Alerts

Create alerts for:

-   Sustained API error-rate increase.
-   p95/p99 latency breach.
-   Database connection saturation.
-   Slow query growth.
-   Queue backlog or oldest-job age breach.
-   Repeated worker failures.
-   AI quota or cost anomaly.
-   Authentication/authorization anomalies.
-   Crash-rate increase.
-   Unexpected data-quality or programme-validation failure spikes.

## 19.3 Runbooks

Document procedures for:

-   Database outage.
-   Queue backlog.
-   AI provider outage.
-   Bad knowledge-data import.
-   Incorrect programme rule deployment.
-   Migration failure.
-   Elevated mobile crash rate.
-   Data correction and replay.
-   Rollback/feature disablement.

------------------------------------------------------------------------

# 20. Testing and validation strategy

## 20.1 Unit tests

Every deterministic rule must have unit tests, including boundary and
invalid cases.

Examples:

-   Movement classification.
-   Muscle role resolution.
-   Set-volume calculations.
-   RIR/RPE validation.
-   Progression rules.
-   Exercise eligibility.
-   Equipment constraints.
-   Programme coverage.
-   Recovery decision thresholds.
-   Idempotency.
-   Version resolution.

## 20.2 Integration tests

Test:

-   Database relationships and constraints.
-   Authentication and authorization.
-   Programme creation and retrieval.
-   Existing workout logging compatibility.
-   Decision persistence.
-   Background jobs and retries.
-   AI adapter timeout and malformed responses.
-   Feature flag disabled/enabled behaviour.

## 20.3 Contract tests

Verify request/response compatibility between mobile app and backend. Do
not break existing API consumers.

## 20.4 Regression tests

Create a baseline test suite for all existing critical flows before
integration. At minimum:

-   Sign-in/session handling.
-   Profile retrieval and update.
-   Existing workout creation.
-   Session tracking.
-   Exercise logging.
-   Set logging.
-   Session completion.
-   Existing history views.
-   Existing nutrition/meal flows if shared code is touched.

## 20.5 Scientific validation

-   Every approved knowledge record has source provenance.
-   Every exercise mapping has review state.
-   Conflicting claims are visible.
-   Uncertain claims remain uncertain.
-   Numerical recommendations are reproducible from stored inputs and
    versions.
-   Historical decisions can be reconstructed.
-   No model output is silently promoted to fact.

## 20.6 Load and resilience tests

Test at agreed concurrency and throughput targets:

-   Normal load.
-   Peak load.
-   Burst traffic.
-   Long-duration soak.
-   Database pool saturation.
-   Queue backlog.
-   AI provider timeout.
-   Worker termination mid-job.
-   Duplicate request delivery.
-   Slow query scenario.
-   Cache outage if cache is used.

Measure p50, p95 and p99 latency, error rate, throughput, CPU/memory,
database connections, queue delay and cost.

## 20.7 Security tests

-   Cross-user data access.
-   Role escalation.
-   Invalid or expired tokens.
-   IDOR.
-   Mass assignment.
-   SQL injection.
-   Rate-limit bypass.
-   Sensitive log leakage.
-   Prompt injection through user free text.
-   Malformed AI structured output.

------------------------------------------------------------------------

# 21. Phased implementation plan

Implement in this order. Do not attempt to build every engine in one
Cursor run.

## Phase 0 --- Repository, database and product-flow audit

**Goal:** Understand what already exists.

Tasks:

1.  Map repository structure.
2.  Identify frontend and backend frameworks.
3.  Identify all API routes and service modules.
4.  Inspect authentication and authorization.
5.  Inspect database provider, schemas, tables, constraints, indexes and
    migrations.
6.  Map existing workout/session/exercise/set logging.
7.  Map profile, goal, equipment and preference data.
8.  Identify background jobs, queue, cache and AI integration.
9.  Identify current tests and deployment pipelines.
10. Draw current architecture and workout data-flow diagrams.
11. Identify duplicate or conflicting data models.
12. Identify critical flows that must not regress.

Deliverables:

-   `docs/workout-intelligence/PHASE_0_REPOSITORY_AUDIT.md`
-   `docs/workout-intelligence/CURRENT_ARCHITECTURE.md`
-   `docs/workout-intelligence/CURRENT_DATABASE_MAP.md`
-   `docs/workout-intelligence/EXISTING_WORKOUT_FLOW.md`
-   `docs/workout-intelligence/RISK_AND_GAP_REGISTER.md`
-   Baseline regression test report.

Acceptance:

-   No code or schema changed.
-   All relevant current entities and flows identified.
-   Uncertainties explicitly listed.
-   User approves target direction.

## Phase 1 --- Target architecture and schema reconciliation

**Goal:** Reconcile this specification with the real application.

Tasks:

1.  Map each proposed entity to an existing table or identify a
    genuinely new entity.
2.  Identify existing fields that can be reused safely.
3.  Define ownership and authorization.
4.  Define module boundaries and typed contracts.
5.  Define versioning strategy.
6.  Define migration sequence.
7.  Define feature flags.
8.  Define initial scale assumptions and service objectives.
9.  Define observability and failure strategy.

Deliverables:

-   `TARGET_ARCHITECTURE.md`
-   `ENTITY_MAPPING_MATRIX.md`
-   `API_CONTRACTS.md`
-   `MIGRATION_PLAN.md`
-   `RELIABILITY_AND_CAPACITY_PLAN.md`
-   Architecture decision records.

Acceptance:

-   No unexplained duplicate entities.
-   No destructive migration proposed without explicit justification.
-   All module dependencies and failure paths documented.

## Phase 2 --- Relational data foundation

**Goal:** Build safe database structures and data governance.

Tasks:

1.  Create only approved new schemas/tables.
2.  Add keys, foreign keys, checks and unique constraints.
3.  Add indexes based on expected queries.
4.  Add ownership/authorization rules.
5.  Add review states and version fields.
6.  Add evidence source and claim-source many-to-many mapping.
7.  Add audit history.
8.  Add migration tests and verification scripts.
9.  Backfill only approved data in bounded batches.

Deliverables:

-   Versioned SQL migrations.
-   Schema diagram.
-   Migration verification report.
-   Rollback/forward-recovery instructions.

Acceptance:

-   Staging migration succeeds.
-   Existing flows still pass.
-   Integrity and authorization tests pass.
-   Query plans reviewed for critical queries.

## Phase 3 --- Anatomical and movement knowledge foundation

**Goal:** Establish validated anatomy and movement records before
workout generation.

Tasks:

1.  Build anatomical regions and structures.
2.  Build muscle catalogue and subdivisions.
3.  Build attachments.
4.  Build joints and joint actions.
5.  Build movement categories.
6.  Build planes and axes.
7.  Build muscle movement/action mappings.
8.  Add aliases and terminology.
9.  Import only sourced, reviewed records.
10. Build admin review and data-quality reports.

Deliverables:

-   Approved initial anatomy dataset.
-   Movement taxonomy.
-   Provenance report.
-   Data import scripts.
-   Knowledge API read endpoints.

Acceptance:

-   No unsupported claims promoted to approved.
-   No duplicate canonical muscles or movements.
-   Hierarchy and foreign-key integrity pass.
-   Every approved record has provenance.

## Phase 4 --- Muscle mechanics foundation

**Goal:** Model functional roles and mechanical context.

Tasks:

1.  Add contraction types.
2.  Map muscle actions to joint actions.
3.  Record role and exercise phase.
4.  Add architecture and resistance-profile structures.
5.  Add confidence, context and evidence.
6.  Validate biarticular and position-dependent mappings.

Acceptance:

-   Context-dependent roles are supported.
-   No universal fixed role is assumed.
-   Unknown values remain unknown.

## Phase 5 --- Exercise biomechanics catalogue

**Goal:** Map exercises and variations accurately.

Tasks:

1.  Create exercise and variation catalogue.
2.  Create equipment catalogue.
3.  Map exercise joint actions and movement patterns.
4.  Map primary, secondary and stabilising muscle roles.
5.  Add resistance profiles where supported.
6.  Add execution variables and technique notes.
7.  Add constraints and safety rules.
8.  Add catalogue search and alternative lookup.
9.  Add scientific review workflow.

Acceptance:

-   Exercise variation is distinct from exercise family.
-   Every approved mapping is sourced and reviewed.
-   No invented activation percentages.
-   Hard exclusions are enforced.

## Phase 6 --- Deterministic training science engine

**Goal:** Calculate reliable training metrics without LLM dependence.

Tasks:

1.  Build set and volume calculations.
2.  Build direct/indirect exposure model.
3.  Build movement and muscle coverage metrics.
4.  Build RIR/RPE validation and handling.
5.  Build performance trend calculations.
6.  Build progression policies.
7.  Build fatigue/readiness indicators with transparent uncertainty.
8.  Version all rules.
9.  Add reproducibility tests.

Acceptance:

-   Same input and versions produce same output.
-   Missing values are not invented.
-   Calculations have unit and boundary tests.
-   Rules are explainable.

## Phase 7 --- Programme Intelligence Engine

**Goal:** Generate validated programme drafts.

Tasks:

1.  Build user constraint evaluation.
2.  Build schedule and session-duration allocation.
3.  Build exercise candidate ranking.
4.  Build exercise redundancy checks.
5.  Build volume/frequency allocation.
6.  Build movement and muscle coverage validation.
7.  Build programme quality report.
8.  Persist immutable programme versions.
9.  Add user review and acceptance flow.

Acceptance:

-   No hard constraint can be overridden by scoring.
-   Programme validation reports all important warnings.
-   Published programme versions are immutable.
-   Existing workout execution flow remains intact.

## Phase 8 --- Hypothesis and adaptive intelligence

**Goal:** Adapt using multi-session evidence rather than isolated
reactions.

Tasks:

1.  Create observations and decision records.
2.  Create competing hypotheses.
3.  Define measurable predictions.
4.  Add confounder and data-quality checks.
5.  Add conservative interventions.
6.  Evaluate outcomes over defined windows.
7.  Add adaptation cooldowns and oscillation prevention.
8.  Add explanation and user approval.
9.  Preserve decision history.

Acceptance:

-   One poor session does not automatically trigger a major programme
    change.
-   Decisions include observations, alternatives, confidence and
    version.
-   User can accept/reject changes.
-   No diagnosis or unsupported causal claim.

## Phase 9 --- AI explanation and localization

**Goal:** Add AI where it improves communication, not where it threatens
correctness.

Tasks:

1.  Build provider adapter.
2.  Define strict schemas.
3.  Add timeouts, quota and retry controls.
4.  Add fallback explanations.
5.  Add prompt versioning.
6.  Add privacy filtering.
7.  Add language/localization layer.
8.  Test malformed outputs and prompt injection.

Acceptance:

-   AI cannot override deterministic calculations.
-   Core functionality works when AI is unavailable.
-   AI output is validated and sanitized.
-   Provider cost and latency are observable.

## Phase 10 --- Mobile integration and staged rollout

**Goal:** Integrate without breaking OSTIN.

Tasks:

1.  Add feature flags for each capability.
2.  Integrate APIs into existing app flows.
3.  Add loading, empty, error and retry states.
4.  Preserve existing navigation and state conventions.
5.  Add clear recommendation explanations.
6.  Allow user acceptance/rejection.
7.  Test supported devices and app lifecycle.
8.  Roll out internally, then to a small cohort, then progressively.
9.  Monitor metrics and crash rates.
10. Maintain a kill switch and rollback plan.

Acceptance:

-   Existing critical flows pass regression tests.
-   New features can be disabled independently.
-   No critical crash or data-loss issue remains.
-   Rollout can be halted without a new app release where backend flags
    allow.

## Phase 11 --- Production hardening and scale validation

**Goal:** Prove the system meets its agreed production requirements.

Tasks:

1.  Run peak and burst load tests.
2.  Run soak tests.
3.  Test database and queue failure.
4.  Test provider outage.
5.  Tune database queries and indexes.
6.  Validate rate limits and backpressure.
7.  Verify monitoring and alerts.
8.  Test recovery and replay.
9.  Review security and privacy.
10. Publish runbooks and operational ownership.

Acceptance:

-   Agreed load target achieved with measured evidence.
-   No unhandled critical failure in tested scenarios.
-   Recovery procedures verified.
-   Service objectives measured and documented.

------------------------------------------------------------------------

# 22. Required diagrams and documentation

Cursor must maintain these files as implementation evolves:

-   `docs/workout-intelligence/README.md`
-   `docs/workout-intelligence/CURRENT_ARCHITECTURE.md`
-   `docs/workout-intelligence/TARGET_ARCHITECTURE.md`
-   `docs/workout-intelligence/CURRENT_DATABASE_MAP.md`
-   `docs/workout-intelligence/ENTITY_MAPPING_MATRIX.md`
-   `docs/workout-intelligence/DATA_DICTIONARY.md`
-   `docs/workout-intelligence/API_CONTRACTS.md`
-   `docs/workout-intelligence/ENGINE_DEPENDENCY_MAP.md`
-   `docs/workout-intelligence/SCIENTIFIC_GOVERNANCE.md`
-   `docs/workout-intelligence/RELIABILITY_AND_CAPACITY_PLAN.md`
-   `docs/workout-intelligence/SECURITY_AND_PRIVACY.md`
-   `docs/workout-intelligence/TEST_STRATEGY.md`
-   `docs/workout-intelligence/DEPLOYMENT_AND_ROLLBACK.md`
-   `docs/workout-intelligence/KNOWN_LIMITATIONS.md`
-   `docs/workout-intelligence/CHANGELOG.md`

At minimum, include Mermaid diagrams for:

1.  Current architecture.
2.  Target architecture.
3.  Engine dependency graph.
4.  Workout generation sequence.
5.  Adaptive decision loop.
6.  Database entity relationships.
7.  Failure and fallback paths.
8.  Deployment and background-job flow.

------------------------------------------------------------------------

# 23. Engine dependency order

``` mermaid
flowchart TD
    GOV[Evidence and Knowledge Governance]
    ANAT[Anatomical Knowledge]
    MOVE[Joint and Movement Intelligence]
    MECH[Muscle Mechanics]
    EX[Exercise Biomechanics]
    SCI[Training Science]
    PROG[Programme Intelligence]
    HYP[Scientific Hypothesis Engine]
    ADAPT[Adaptive Workout Intelligence]
    APP[OSTIN App Integration]

    GOV --> ANAT
    GOV --> MOVE
    ANAT --> MOVE
    ANAT --> MECH
    MOVE --> MECH
    MECH --> EX
    MOVE --> EX
    EX --> SCI
    SCI --> PROG
    EX --> PROG
    PROG --> HYP
    SCI --> HYP
    HYP --> ADAPT
    PROG --> ADAPT
    ADAPT --> APP
```

The order is intentional. Programme generation must not depend on
unreviewed anatomy. Adaptation must not begin until the system can
reliably read actual execution data and calculate reproducible metrics.

------------------------------------------------------------------------

# 24. Initial release scope versus later sophistication

Do not attempt to populate every conceivable scientific measurement
before the first useful release.

## 24.1 Minimum reliable foundation

-   Major muscles and relevant subdivisions.
-   Major joints and joint actions.
-   Movement planes and axes.
-   Core contraction types.
-   Reviewed exercise catalogue.
-   Exercise-to-muscle and exercise-to-joint mappings.
-   Equipment requirements.
-   User goals, schedule and constraints.
-   Workout execution integration.
-   Basic volume and progression calculations.
-   Programme coverage validation.
-   Decision history and explainability.
-   Feature flags, tests and monitoring.

## 24.2 Later enhancements

-   Detailed muscle architecture datasets.
-   Quantitative resistance curves.
-   Individualised moment-arm estimates.
-   Advanced fatigue models.
-   More sophisticated exercise ranking.
-   Calibrated individual response models.
-   Wearable-derived recovery signals.
-   Advanced causal inference or controlled n-of-1 experimentation.
-   More detailed multi-language scientific explanations.

These advanced features must only be added when the data quality,
evidence and validation methods justify them.

------------------------------------------------------------------------

# 25. Acceptance checklist for the complete system

## Scientific correctness

-   [ ] Muscles and subdivisions are represented without duplicate
    canonical records.
-   [ ] Attachments point to structured anatomical structures.
-   [ ] Joint actions and movements are distinct entities.
-   [ ] Planes and axes are modelled separately.
-   [ ] Muscle roles are context-dependent.
-   [ ] Contraction phases are represented.
-   [ ] Exercise variations are distinct.
-   [ ] Evidence provenance is available for approved claims.
-   [ ] Conflicting and uncertain evidence is preserved.
-   [ ] EMG is not treated as direct proof of hypertrophy.

## Programme quality

-   [ ] User constraints are validated.
-   [ ] Exercise selection is explainable.
-   [ ] Hard safety constraints cannot be overridden by scores.
-   [ ] Muscle and movement coverage are checked.
-   [ ] Volume and frequency are calculated with versioned rules.
-   [ ] Progression requires sufficient evidence.
-   [ ] Published programme versions are immutable.
-   [ ] Users can review and reject recommendations.

## Data integrity

-   [ ] Existing workout logs remain the source of truth for completed
    work.
-   [ ] Prescriptions and performed sets are separate.
-   [ ] Foreign keys and check constraints are present.
-   [ ] Ownership and authorization are enforced.
-   [ ] Migrations are additive and tested.
-   [ ] Historical decisions retain version information.
-   [ ] No uncontrolled cascade deletion exists.

## Reliability and scale

-   [ ] Core logging works without AI.
-   [ ] External dependencies have timeouts and circuit breakers.
-   [ ] Jobs are idempotent and retry-safe.
-   [ ] Database connections are bounded.
-   [ ] Queries are measured and indexed appropriately.
-   [ ] Rate limits and backpressure are implemented.
-   [ ] Load and soak tests meet agreed targets.
-   [ ] Monitoring and alerts are active.
-   [ ] Recovery and rollback procedures are tested.

## Security and privacy

-   [ ] All user-specific APIs are authenticated.
-   [ ] All access is authorized server-side.
-   [ ] Cross-user access tests pass.
-   [ ] Secrets are not in source control.
-   [ ] AI receives only necessary data.
-   [ ] Sensitive logs are avoided.
-   [ ] Admin knowledge changes are audited.

## Product integration

-   [ ] Existing app flows continue to work.
-   [ ] New capabilities are feature-flagged.
-   [ ] User-facing explanations are understandable.
-   [ ] Error, empty and loading states exist.
-   [ ] User approval is required for material changes.
-   [ ] Rollout can be stopped safely.

------------------------------------------------------------------------

# 26. Master instruction to Cursor

Use the following as the first implementation instruction after adding
this document to the repository.

> Read
> `docs/workout-intelligence/OSTIN_WORKOUT_INTELLIGENCE_MASTER_SPEC.md`
> completely. Treat it as the product and engineering contract.
>
> **Do not implement the engines yet. Start with Phase 0 only.**
>
> Audit the complete OSTIN repository and the current Neon PostgreSQL
> schema. Identify the actual frontend/backend architecture,
> authentication and authorization, API conventions, migrations,
> workout/session/exercise/set logging, user profile and goal models,
> existing AI integration, background jobs, deployment configuration and
> tests.
>
> Preserve all existing working functionality. Do not replace the
> backend, create a second database, rewrite the app, change navigation,
> change authentication, or modify production data.
>
> Produce the Phase 0 deliverables listed in this specification. Include
> Mermaid diagrams, actual file paths, actual table names, API routes,
> relationships, data flows, existing tests, risks, missing information
> and conflicts with this specification. Distinguish verified facts from
> assumptions.
>
> Do not invent files, tables, endpoints, environment variables or
> infrastructure. If access to Neon or another resource is unavailable,
> state exactly what could and could not be inspected and provide the
> safest next step.
>
> Do not change source code, database schema, migrations, dependencies
> or deployment configuration during Phase 0. You may add audit
> documentation only if it does not alter application behaviour.
>
> At the end, provide:
>
> 1.  A concise architecture summary.
> 2.  A complete existing-entity-to-proposed-entity mapping.
> 3.  A list of reusable existing components.
> 4.  A list of genuinely new components required.
> 5.  Critical risks and unresolved questions.
> 6.  A proposed Phase 1 plan.
> 7.  Evidence that no application or database behaviour was changed.
>
> Stop after Phase 0 and wait for explicit approval before Phase 1.

------------------------------------------------------------------------

# 27. Subsequent phase prompt template

Use this template for each later phase. Replace the phase number and
name.

> Implement **Phase \[N\] --- \[PHASE NAME\]** from
> `docs/workout-intelligence/OSTIN_WORKOUT_INTELLIGENCE_MASTER_SPEC.md`.
>
> First read the master specification and the approved outputs from all
> completed phases. Do not repeat completed work. Do not skip any
> acceptance criterion.
>
> Before coding, state:
>
> -   What will change.
> -   Which existing files and tables are affected.
> -   Which new files, tables, APIs or jobs are required.
> -   How backward compatibility is preserved.
> -   How the change will be tested.
> -   How it will be rolled back or disabled.
>
> Implement only this phase. Preserve all existing working
> functionality. Use the existing Neon database and current
> authentication model. Do not introduce a new provider or
> infrastructure dependency without explaining why and obtaining
> approval.
>
> Use deterministic code for calculations and validation. AI output must
> remain untrusted and must never bypass typed validation, permissions,
> scientific review or safety rules.
>
> Add tests for normal cases, edge cases, invalid input, failure paths,
> concurrency and authorization where applicable. Update the
> documentation and diagrams.
>
> Run the relevant tests and report exact commands and results. Do not
> claim a test passed if it was not run. List any skipped tests and why.
>
> Stop at the end of the phase and wait for approval before starting the
> next phase.

------------------------------------------------------------------------

# 28. Final engineering principle

The OSTIN Workout Intelligence Engine should be built as a scientific
knowledge system connected to a deterministic training decision system,
supported by AI for communication and carefully bounded interpretation.

Its quality must come from:

1.  Correct and governed knowledge.
2.  Explicit relational data.
3.  Transparent, deterministic calculations.
4.  Context-aware exercise biomechanics.
5.  Versioned training rules.
6.  Real user performance data.
7.  Conservative adaptive decisions.
8.  Reproducible tests.
9.  Resilient infrastructure.
10. Continuous measurement and review.

The objective is not to make the AI sound confident. The objective is to
make every important recommendation traceable, testable, explainable,
appropriately uncertain and safe to operate at scale.
