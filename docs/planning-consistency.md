# Planning consistency

Canonical rule for mesocycle length. Every layer (create form, calendar UI, `PlanningService`, SQLite) uses this.

## Rule

`mesocycle.weeks` is **work weeks only**.

A mandatory deload week is always appended:

```
calendarWeeks = workWeeks + 1
```

The last calendar week (`order === workWeeks`, 0-based) is the deload.

| User sets slider | Work weeks | Deload | Weeks shown in Plan |
| --- | --- | --- | --- |
| 4 | 4 | 1 | 5 (W1–W4 standard, W5 Deload) |
| 6 | 6 | 1 | 7 |

Deload is not optional. `autoDeload` in SQLite stays `true` on insert for compatibility; it is not a user toggle.

## Volume on deload

Work-week set schemes are copied onto the deload week, then `applyDeloadToScheme` runs:

- `numSets = max(1, floor(numSets * 0.5))`
- `targetRpe` drops by 2 when present (floor 5)

## Persistence

Creating a mesocycle writes, in one transaction:

1. Mesocycle row (including split, sessions/week, volume preset, selected exercise ids)
2. One microcycle row per calendar week
3. Planned sessions for each microcycle (`sessionsPerWeek` days)
4. Planned exercises and set schemes per session (deload schemes already reduced)

The week screen and the live workout read those rows. They do not regenerate the plan in memory.

## Existing local data

Old mesocycles created before this rule may have the wrong microcycle count and no planned sessions.

Reset local SQLite from **Profile → Reset Database (Dev Only)** and create the plan again.
