# Planning consistency

Rules every layer (create form, calendar UI, `PlanningService`, SQLite) follows.
The code is in `src/services/planningService.ts`; `tests/planningService.test.js`
checks these rules against the real exercise catalog.

## Calendar

`mesocycle.weeks` is **work weeks only**. A mandatory deload week is always appended:

```
calendarWeeks = workWeeks + 1
```

The last calendar week (`order === workWeeks`, 0-based) is the deload.

| User sets slider | Work weeks | Deload | Weeks shown in Plan |
| --- | --- | --- | --- |
| 4 | 4 | 1 | 5 (W1–W4 standard, W5 Deload) |
| 6 | 6 | 1 | 7 |

Deload is not optional. `autoDeload` in SQLite stays `true` on insert for compatibility; it is not a user toggle.

## Split

`sessionsPerWeek` (3–7) days cycle through the split's focuses, lettered by
repetition: PPL ×7 is Push A, Pull A, Legs A, Push B, Pull B, Legs B, Push C.

## Exercises per session

Each focus has a list of slots (Push: chest press, shoulder press, chest
accessory, side delts, triceps; Legs: squat, hinge, single-leg or quad,
hamstrings, calves, core; and so on). A slot is filled from the user's selected
exercises by pattern, group and prime mover (`primaryMuscles[0]`).

- **Main lifts** (the compound slots) are always filled: if the selection has
  nothing that fits, they fall back to the full catalog.
- **Accessories** only use the selection; a slot with no match is left out.
- No exercise appears twice in a session.
- Repeated days (A, B, C) start from a different exercise, so they are not copies.

Swaps offer up to four alternatives that share a prime mover or other primary
muscle with the planned exercise, closest first.

## Effort and volume per week

`targetRir` (0–3, the "Target RIR" slider) is reached in the **last work week**.
Week 1 starts at 3 RIR and the weeks in between step down evenly. `targetRpe` is
always `10 − RIR`.

| Work weeks | Target 2 | Target 1 | Target 0 |
| --- | --- | --- | --- |
| 4 | 3 · 3 · 2 · 2 | 3 · 2 · 2 · 1 | 3 · 2 · 1 · 0 |

Base sets per exercise depend on how often that focus comes round in the week
(once: 4, two or three times: 3, more: 2). Main lifts get one extra set on
Strength blocks; accessories get one set fewer, minimum 2.

With **volume ramp** on, main lifts gain one set in the second half of the block
and accessories one set in its last third. Without it, every work week repeats
week 1. Sets are capped at 6 for main lifts and 4 for accessories.

Reps: main lifts 8–12 (Hypertrophy) or 4–6 (Strength); compound accessories
8–12; isolation accessories 10–15, or 8–12 on Strength blocks.

## Deload

The deload week keeps the exercises, uses 4 RIR (RPE 6), halves week-1 sets
(`applyDeloadToScheme`: `max(1, floor(sets × 0.5))`) and adds no ramp.

## Holds

Holds are the catalog exercises with a `hold` protocol, counted in seconds
(`docs/tendon-load.md`, sections 5 to 7). They never fill a slot counted in reps.
A block gets them when its selection includes them:

- The **Tendon holds** switch on the create screen adds the knee and calf holds,
  the two with studies behind them.
- Any hold can be picked in the exercise list (the **Holds** filter). Grip holds
  are tagged as having no studies.
- Changing the split re-applies the recommended exercises and keeps the holds.

`planHolds` places them:

- **Days**: the leg days (Legs, Lower, Full Body). Pulling days are left out on
  purpose: grip work on top of a lot of pulling loads the elbow. At most 4 days a
  week, as in the studies.
- **Full Body with 5 or more sessions**: every other session, since some of
  them fall on consecutive days.
- **Which**: every tendon hold (knee, calf) goes on each of those days. Grip
  holds go one a day, in turns that carry on from week to week.
- **Order**: after the main lifts, before the accessories.
- **Sets**: the protocol's own (knee 4, calf 5, grip 3), with no ramp. The
  deload halves them. Seconds and rest come from the catalog.
- **Reps**: the slot stores an accessory's range (10–15, or 8–12 on Strength)
  and its prescription. They are used only if the hold is swapped for an
  exercise counted in reps.

A selection of holds alone plans the exercises counted in reps as if nothing
was chosen.

Hold days per week; the create screen shows the number:

| Split | 3 | 4 | 5 | 6 | 7 |
| --- | --- | --- | --- | --- | --- |
| Full Body | 3 | 4 | 3 | 3 | 4 |
| Upper/Lower | 1 | 2 | 2 | 3 | 3 |
| PPL | 1 | 1 | 1 | 2 | 2 |

## Persistence

Creating a mesocycle writes, in **one transaction**:

1. Mesocycle row (split, sessions/week, volume preset, target RIR, selected exercise ids)
2. One microcycle row per calendar week
3. Planned sessions for each microcycle (`sessionsPerWeek` days)
4. Planned exercises and set schemes per session (deload schemes already reduced)

The week screen and the live workout read those rows. They do not regenerate the plan in memory.

Foreign keys are on (`src/db/client.ts`), so deleting a macrocycle or a
mesocycle removes its weeks, sessions and day progress. Logged workouts and
sets are kept.

## Progress

Day progress (`workout_day_status`) is keyed by **mesocycle, week and day**.
A day is `completed` when every planned exercise has at least one logged set,
otherwise `partial`. Re-logging can complete a partial day but never turns a
completed day back into partial. A week opens once every day of the previous
week of the same block is completed.

Saving a workout writes the session, its sets and the day status in one
transaction.

## Existing local data

Mesocycles created before the persisted plan existed may have the wrong
microcycle count and no planned sessions. Delete the block from the Plan tab
and add it again.

Day statuses recorded before migration `0006` had no mesocycle; the migration
assigns them to the oldest mesocycle.
