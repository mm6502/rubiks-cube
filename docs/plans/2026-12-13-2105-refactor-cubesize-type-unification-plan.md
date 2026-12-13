---
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
created_at: 2026-12-13
topic: CubeSize type unification
type: refactor
execution: code
---

## Goal Capsule

- **Objective:** The supported cube-size range is enforced by the type system
  across `src/`, so an out-of-range size is a compile error inside the
  application and is rejected exactly once at the trust boundary; dead-code
  analysis stops reporting `CubeSize` and the types that depend on it as unused.
- **Means:** Replace `cubeSize: number` / `size: number` in `src/` public and
  internal APIs with `CubeSize` from `src/cube/types/common.ts`, keeping
  `isSupportedSize()` as the single runtime guard at external-input boundaries
  (KTD1).
- **Authority:** Product decisions settled in the 2026-12-13 brainstorm
  dialogue; scope limited to `src/` per user direction.
- **Execution profile:** Standard depth, single-pass refactor; no rollout or
  migration concerns.
- **Stop conditions:** Any change that requires runtime behavior beyond the R5
  range narrowing, or any `as CubeSize` cast outside a guard site.
- **Finisher:** `ce-work` executes the units; the user reviews the diff.

---

## Product Contract

### Summary

Make `CubeSize` the real single source of truth for the supported-size range in
`src/`, and give every type fallow reports as unused an explicit disposition.
Today the size type exists and is documented as such, but every consumer — core
domain, views, interaction, persistence — passes plain `number`, so the compiler
cannot catch an invalid size and fallow reports `CubeSize` plus 44 other types
as dead code. This work tightens the types without changing runtime behavior.

### Problem Frame

`src/cube/types/common.ts` defines `SUPPORTED_SIZES`, `CubeSize`, and
`isSupportedSize()` and documents them as the single source of truth for the
supported-size range. In practice the type is unused: core and view APIs all
take `cubeSize: number` (verified across `src/cube/core/*`, `src/cube/utils/*`,
`src/views/*`, `src/interaction/*`, `src/view-manager/*`). The guard in
`src/application.ts` narrows to `number`, discarding the `CubeSize` type.
Consequences: invalid sizes are only caught at runtime, and static analysis
flags the type layer as dead code — a false signal that invites deleting the
very types meant to prevent the bug class.

### Requirements

**Type surface**

- R1. Every function, method, interface field, and class field in `src/` that
  represents a cube size is typed `CubeSize` instead of `number`, including the
  core domain (`src/cube/core/*`, `src/cube/utils/*`), views, interaction, and
  view-manager layers.
- R2. The runtime guard `isSupportedSize()` remains the only place an untrusted
  `number` becomes a `CubeSize`; after the guard, no `as CubeSize` casts appear
  in `src/`.
- R3. `src/application.ts`'s private `isSupportedSize` narrows to `CubeSize` (or
  is removed in favor of the shared guard), so the narrowing is not lost at the
  app boundary.

**Boundary behavior**

- R4. External-input boundaries — state import (`parseStateString` in
  `src/cube/core/state-persistence.ts`), localStorage reads, and
  DOM/attribute-derived sizes — validate with `isSupportedSize()` and reject or
  fall back to the existing default. The only user-visible change is the R5
  range narrowing: sizes 8–10, which the import guard accepts today, are
  rejected after the change.
- R5. The current import-time bound check in `state-persistence.ts` (accepts
  2–10) is replaced by the `SUPPORTED_SIZES`-derived guard, so the accepted
  range is defined in one place.

**Dead-code resolution**

- R6. After R1–R5, `CubeSize` and the types that exist to describe
  size-dependent shapes are consumed by production code.
- R7. Every type fallow reports as unused (45 at analysis time, 2026-12-13)
  receives an explicit disposition: (a) un-export it when only its own module
  consumes it — verified cases include `DragCallbacks`,
  `DragStateMachineOptions`, `PointerDownOptions`, `PointerUpResult`,
  `AnimationConfig`, `BasicAnimationConfig`, `RotationAnimationOptions`,
  `AnimateMoveResult`, `StickerLookupResult`; (b) wire it to its intended
  consumer when the consumer exists but the agent never used it; or (c) delete
  it when nothing needs it.
- R8. The disposition of every unused type is recorded in the implementation
  plan (ce-plan output), not left to per-type improvisation during coding.

### Key Decisions

- **Scope is `src/` only** (session-settled: user-directed — chosen over
  including `scripts/` or tests-only changes: user selected the narrowest
  scope). Governs R1, R4.
- **All unused types get a disposition, not a blanket ignore** (session-settled:
  user-directed — chosen over leaving the ~45 non-size types out of scope: the
  user wants each one marked internal or proposed for removal). Governs R7, R8.
- **Guard-at-boundary, `CubeSize` everywhere inside** (session-settled:
  user-approved — chosen over keeping `number` in internal helpers: the compiler
  then enforces the range for the whole application, which is the point of the
  type). Governs R1, R2, R4.
- **No literal size switches introduced.** The codebase has no
  `case 2:`–`case 7:` switches today; size-specific behavior stays
  arithmetic/data-driven. This requirement exists to prevent the refactor from
  being "fixed" by adding literal branches.
- **Orphaned localStorage entries for sizes 8–10 are left in place**
  (session-settled: user-directed — chosen over adding cleanup logic: the keys
  are harmless and unreachable after R5). Governs R4.
- **The redundant lower-bound check in the `CubieManager` constructor is unified
  into the guard flow** (session-settled: user-directed — chosen over leaving
  it: after R1 the constructor takes `CubeSize`, making the `cubeSize < 2` throw
  dead code). Governs R1, R2.

### Acceptance Examples

- AE1. Covers R1, R2. Given a call site passing `cubeSize: 8` inside `src/`,
  when type-checking runs, then `tsc` reports an error (previously it compiled
  silently).
- AE2. Covers R4, R5. Given a state string whose embedded size is 11, when
  import runs, then the import is rejected with the same user-visible outcome as
  today (no crash, no partial state). Given a state string whose embedded size
  is 9, when import runs after R5, then the import is rejected (previously the
  2–10 guard accepted it).
- AE3. Covers R6, R7. Given `fallow` dead-code analysis after the change, then
  no type from the 2026-12-13 unused-types list is reported as unused — each was
  un-exported, wired, or deleted per its recorded disposition.

### Scope Boundaries

- `scripts/` is out of scope, except for the call sites that already import
  size-typed generator APIs from `src/`
  (`scripts/circular-layout/check-shipped.ts`, `analyse-labels.ts`,
  `render-previews.ts`, `analyse-tangency.ts`, `analyse-ghost-enclosure.ts`,
  `check-3x3-fidelity.ts`, and `scripts/circular-svg/generate.ts`): these must
  adopt `CubeSize` at their call sites, because `npm run type-check` chains a
  scripts type-check that is part of the verification baseline. Other `scripts/`
  code (including the literal `Record<number, …>` size table in
  `analyse-labels.ts`) may adopt `CubeSize` later.
- Test files change only where signatures force it; no new test coverage targets
  are introduced beyond keeping the existing suite green. Sole exception: the U4
  fallback test case (an unsupported stored size falls back to the default),
  which covers the R4 boundary behavior this refactor changes.
- No runtime behavior changes: this is a type-level refactor plus the R5 guard
  consolidation.
- Orphaned localStorage keys for sizes 8–10 are not cleaned up (session-settled
  Key Decision above).

### Dependencies / Assumptions

- `CubeSize` is a union of literal numbers (`2 | 3 | 4 | 5 | 6 | 7`), so
  widening back to `number` at a boundary is always safe; the refactor only
  tightens, never loosens.
- The existing suite (122 files / 2851 tests) and `npm run type-check` are the
  verification baseline; both currently pass.

### Sources / Research

- `docs/solutions/logic-errors/directional-180-moves.md` — prior learning: named
  constants over literals; bare numeric literals silently bypass the new value
  and required updating ALL consumers. Same refactor shape as this one: the
  range lives in `SUPPORTED_SIZES`, and every literal-size site must be found,
  not just the obvious ones.
- fallow 3.58.0 dead-code analysis (2026-12-13): 45 unused types; per-type
  consumer classification verified by grep (see the disposition table in the
  Planning Contract).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Bottom-up retyping order: types → core → utils → interaction → views →
  application.** Retype `src/cube/types/common.ts` consumers first so each layer
  compiles against the tightened signatures below it; `tsc` then surfaces every
  remaining `number` call site as an error instead of the implementer hunting
  them.
- KTD2. **Delete the private `isSupportedSize` wrapper in `src/application.ts`;
  import the shared guard directly** (session-settled: user-approved — chosen
  over keeping a narrowing wrapper: the private method at
  `src/application.ts:52` only delegates to the shared guard, so it adds no
  narrowing value). Governs R3.
- KTD3. **Un-export is the default disposition for module-internal types; no
  `@internal` annotation layer.** 39 of the 45 unused types have zero references
  outside their own module (grep-verified); dropping `export` is the smallest
  change that silences fallow without inventing a new convention.
  `ParametersFile` is the exception: three `scripts/circular-layout/*` files
  import it, so it stays exported (see the disposition table). Governs R7.
- KTD4. **`LabelContent`, `LabelGeometry`, and `FaceEllipseGeometry` are false
  positives — keep the functions, un-export the type names.** fallow flags them
  unused, but grep shows their _functions_ (`labelContent`, `labelGeometry`,
  `faceEllipseGeometry`) are consumed by
  `src/views/circular/svg-generator/emit.ts`; only the type names are referenced
  solely in their own module's return annotations. Disposition: un-export the
  type names (they are return-type annotations, not a public contract). Governs
  R7.
- KTD5. **The duplicate `FaceScreenBasis` type in
  `src/interaction/drag-decision-overlay.ts:34` is deleted; the overlay imports
  the live definition from `src/views/circular/direction-mapping.ts:12`.** The
  overlay's local copy is consumed by its own functions (`computeCrossArms`,
  `computeFaceScreenBasis`, `showCross`), so it cannot simply be deleted — but
  the views→interaction import direction is already established
  (`src/views/flat/touch-handler-overlays.ts` imports `computeFaceScreenBasis`
  from the overlay), so the overlay importing the type from `direction-mapping`
  adds no new layering edge. Governs R7.

### High-Level Technical Design

The refactor is a single data-flow tightening: one trusted source
(`SUPPORTED_SIZES` / `isSupportedSize` in `src/cube/types/common.ts`) feeds
every layer, and the type flows inward from the boundaries.

```mermaid
flowchart TB
  EXT[External input: state string, localStorage, DOM] -->|number| G{isSupportedSize guard}
  G -->|CubeSize| CORE[cube/core + cube/utils]
  G -->|CubeSize| APP[application.ts]
  CORE --> INT[interaction]
  APP --> INT
  INT --> VIEWS[views: basic, circular, flat]
  VIEWS --> SVG[svg-generator]
```

Sequencing follows the arrows: retype the source of truth, then each downstream
layer, letting `tsc` errors enumerate the call sites.

### Assumptions

- The 45-type fallow inventory from 2026-12-13 is current; if fallow reports new
  unused types mid-implementation, they get a disposition by the same rules
  (KTD3–KTD5) rather than blocking.
- `npm run type-check` chains the `scripts/` type-check, so the in-scope
  `scripts/` call sites are caught by the standard gate.

### Implementation Constraints

- No `as CubeSize` casts outside guard sites (R2).
- No literal size switches (Key Decision above).
- `isolatedModules: true`: `CubeSize` is a type alias, so cross-file imports are
  safe; no `const enum` concerns.

### Residual Concerns (carried, not blocking)

- Orphaned localStorage entries for sizes 8–10 remain after R5 (session-settled:
  leave).
- The deferred UX question from the brainstorm — whether rejecting sizes 8–10 at
  import needs a user-visible message — stays deferred; R4 keeps today's
  rejection outcome.

---

## Implementation Units

### U1. Retype the size source of truth and core domain

- **Goal:** `src/cube/types/common.ts` and `src/cube/core/*` +
  `src/cube/utils/*` speak `CubeSize` end to end.
- **Requirements:** R1, R2, R5
- **Files:** `src/cube/types/common.ts`, `src/cube/core/*` (34 `number` size
  hits across 8 files, incl. `state-persistence.ts`), `src/cube/utils/*` (21
  hits across 9 files)
- **Approach:** Replace the 2–10 bound check in `parseStateString`
  (`src/cube/core/state-persistence.ts:180`) with `isSupportedSize`; retype
  `storageKeyForSize`, `loadState`, `clearState`, `hasSavedState`,
  `saveLastSize` (`:85`–`:466`) to `CubeSize`; `loadLastSize` already uses the
  guard. Remove the now-dead `cubeSize < 2` throw in the `CubieManager`
  constructor (`src/cube/core/cubie-manager.ts:36`) per the session-settled Key
  Decision — the constructor parameter becomes `CubeSize`, so the check is
  unreachable.
- **Test Scenarios:** `parseStateString` rejects embedded sizes 8, 9, 10, 11
  (AE2); accepts 2–7 unchanged; `CubieManager` constructs for every supported
  size.
- **Verification:** `npm run type-check` shows no `number`-typed size parameters
  left in `src/cube/`.

### U2. Retype interaction and view-manager layers

- **Goal:** `src/interaction/*` and `src/view-manager/*` pass `CubeSize`
  through.
- **Requirements:** R1
- **Files:** `src/interaction/*` (11 hits across 6 files), `src/view-manager/*`
  (incl. `panel-positioning.ts`, `view-registry.ts`)
- **Approach:** Fix the widening site
  `DEFAULT_SUPPORTED_SIZES: readonly number[]` in
  `src/view-manager/view-registry.ts:28` to `readonly CubeSize[]`. Apply the
  interaction-layer dispositions from the table below while touching each file.
- **Test Scenarios:** none — type-level only; existing interaction tests must
  stay green.
- **Verification:** `npm run type-check` clean for these directories.

### U3. Retype views and svg-generator

- **Goal:** `src/views/*` (basic, circular, flat) and the svg-generator consume
  `CubeSize`.
- **Requirements:** R1
- **Files:** `src/views/basic/*` (25 hits across 15 files),
  `src/views/circular/*` (15 hits across 9 files, incl. `svg-generator/*` 38
  hits across 6 files), `src/views/flat/*` (13 hits across 6 files)
- **Approach:** Straight retyping; the svg-generator's `cubeSize` parameters
  flow from view state, so no new guards are introduced here (R2 — guards live
  at boundaries only).
- **Test Scenarios:** none — type-level only; existing view tests must stay
  green.
- **Verification:** `npm run type-check` clean for `src/views/` (errors in
  `src/application.ts` and `scripts/` are expected until U4/U6 land); `npm test`
  green.

### U4. Consolidate the application boundary

- **Goal:** `src/application.ts` narrows to `CubeSize` without a private
  wrapper.
- **Requirements:** R3
- **Files:** `src/application.ts`
- **Approach:** Delete the private `isSupportedSize` at `:52` and import the
  shared guard from `@/cube/types` (already imported at `:4`); update its two
  call sites (`:37`, `:186`) to the shared guard's `size is CubeSize` narrowing
  (KTD2).
- **Test Scenarios:** existing application tests cover size selection; add one
  case asserting an unsupported stored size falls back to the default (AE2 shape
  at the app boundary).
- **Verification:** `npm run type-check`; `npm test`.

### U5. Apply the unused-type dispositions

- **Goal:** All 45 fallow-flagged unused types resolved per the table below.
- **Requirements:** R6, R7, R8
- **Files:** the 30 files listed in the disposition table
- **Approach:** Un-export the 39 module-internal types (KTD3); delete the
  duplicate `FaceScreenBasis` type in the drag overlay and import the live
  definition from `direction-mapping` (KTD5); un-export the three svg-generator
  type names flagged as false positives (KTD4). `ParametersFile` stays exported
  (scripts consume it). Do this per file as U1–U3 touch them, or as one pass
  after — either order works since the dispositions are file-local.
- **Test Scenarios:** none — export-surface only; the suite must stay green.
- **Verification:** `npx fallow dead-code --quiet` reports zero unused types
  from the 2026-12-13 list (AE3).

### U6. Adopt `CubeSize` at in-scope `scripts/` call sites

- **Goal:** The scripts type-check chained by `npm run type-check` passes with
  the tightened generator APIs.
- **Requirements:** R1 (scope-boundary exception)
- **Files:** `scripts/circular-layout/check-shipped.ts`, `analyse-labels.ts`,
  `render-previews.ts`, `analyse-tangency.ts`, `analyse-ghost-enclosure.ts`,
  `check-3x3-fidelity.ts`, `scripts/circular-svg/generate.ts`
- **Approach:** Import `CubeSize` from `@/cube/types` (or the repo's existing
  scripts alias) and type the size literals/variables at the call sites; no
  other `scripts/` changes. In `scripts/circular-svg/generate.ts`, the
  CLI-parsed size (`Number(arg)` at `:50`) is untrusted input: validate it with
  `isSupportedSize()` and exit with the existing usage error on failure, rather
  than casting.
- **Test Scenarios:** none — the scripts type-check is the test.
- **Verification:** `npm run type-check` (includes scripts).

---

## Verification Contract

| Check                     | Command                        | Proves                                                             |
| ------------------------- | ------------------------------ | ------------------------------------------------------------------ |
| Type gate (src + scripts) | `npm run type-check`           | R1–R3, U6; AE1                                                     |
| Test suite                | `npm test`                     | No behavior regression; AE2 cases                                  |
| Dead-code re-scan         | `npx fallow dead-code --quiet` | R6, R7; AE3                                                        |
| Full quality gate         | `npm run all`                  | lint → format → type-check → test:coverage → build; final sign-off |

Coverage thresholds (70%) must not regress. `npm run build` confirms the
single-file output still produces.

---

## Definition of Done

- All six units complete; `npm run all` passes end to end.
- `npx fallow dead-code` reports no unused types from the 2026-12-13 inventory.
- No `as CubeSize` casts outside guard sites; no literal size switches added.
- Test files changed only where signatures forced it.
- No abandoned-attempt code left in the diff (e.g., half-retyped signatures,
  commented-out guards).

---

## Appendix: Unused-Type Disposition Table

Classification method: for each of the 45 fallow-flagged types, grep counted
references in other production files vs. test files. "Un-export" = drop
`export`, keep the type for its module's internal use.

| Disposition                     | Types                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Un-export (39)                  | `MoveFamily`, `FaceBasis`, `LegalityIssueCode`, `LegalityIssue`, `StateLegalityReport`, `LogConfig`, `LogListener`, `MoveIconMetadata`, `MoveIconPreset`, `MoveIconResolution`, `DragLabelPositionParams`, `DragLabelPositionResult`, `DragCallbacks`, `DragStateMachineOptions`, `PointerDownOptions`, `PointerUpResult`, `KeyboardMoveInput`, `WholeCubeNotationPolicy`, `SliceTarget`, `PanelState`, `BasicAnimationConfig`, `RotationAnimationOptions`, `AnimateMoveResult`, `BasicViewCommandContext`, `RotationResult`, `AxisAngle`, `LayerTurn`, `BasicTouchHandlerOptions`, `AnimationConfig`, `StickerLookupResult`, `EmitOptions`, `GenerationResult`, `GhostParameters`, `ValidationInput`, `PendingStickerCross`, `ZoomPanPointerDelegate`, `ZoomPanControllerOptions`, `FlatViewState`, `Bounds` |
| Un-export as false positive (3) | `LabelContent`, `LabelGeometry`, `FaceEllipseGeometry` — functions consumed by `svg-generator/emit.ts`; type names used only in own-module return annotations (KTD4)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Keep exported (1)               | `ParametersFile` — imported by three `scripts/circular-layout/*` files; un-exporting it would break the scripts type-check chained by `npm run type-check`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Delete duplicate (1)            | `FaceScreenBasis` in `src/interaction/drag-decision-overlay.ts:34` — the overlay imports the live definition from `src/views/circular/direction-mapping.ts:12` (KTD5)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Anchor (1)                      | `CubeSize` — fallow flags it only because nothing consumed it before this refactor; R1 retyping makes it consumed. Never un-exported.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

The 39 + 3 = 42 un-exported types, plus `ParametersFile` (keep exported), the
`FaceScreenBasis` duplicate (deleted), and the `CubeSize` anchor, account for
all 44 distinct types in the 2026-12-13 inventory. The remaining one fallow
entry is a duplicate listing of `CubeSize` (it appears in both the unused-type
and unused-export lists).
