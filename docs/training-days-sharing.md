# Training days shared with Pollo y Arroz

EarnBurn publishes the `training_days` dataset of
[shared_health_contract](https://github.com/albertocb/shared_health_contract),
so Pollo y Arroz can tell training days from rest days. It never leaves the
phone. What Pollo y Arroz does with it is decided there.

Off by default: Profile → "Share with Pollo y Arroz". Turning it off removes
what was shared. The switch is hidden in Expo Go, which lacks the library.

## Where things are

- `src/training/trainingDays.ts`: pure logic, builds the rows. Tested in `tests/trainingDays.test.js`.
- `src/services/trainingDaysService.ts`: reads the data and publishes it, or clears it.
- `src/hooks/useTrainingDaysSync.ts`: publishes on start, when the plan, schedule, language or body weight change, when a workout is saved, and on opening and leaving the app.

## Rules

- One row per day, from 7 days ago to 28 ahead; each publication replaces them all.
- Days ahead follow the gym reminders (`docs/gym-reminders.md`): each gym day takes the next session not yet logged. Three hours after today's start with nothing logged, today is `skipped`.
- Days gone by are what was logged. A gym day with nothing logged is `skipped`, using the current schedule: past schedules are not kept.
- **Without a gym schedule** (its switch off) the days ahead have no row, and today has none until it is trained: unknown is not rest.
- A day without a session stays in the block and week of the last session, or of the next when there is none before.
- `estimated_duration_min`: the real length once trained; before, the median of the last 8 weeks (deloads against deloads when there are any). Clocks under 10 min or over 4 h are ignored.
- `estimated_kcal`: (3.5 − 1) MET × body weight × hours. 3.5 MET is lifting with multiple exercises in the [Compendium of Physical Activities](https://pacompendium.com/conditioning-exercise); the resting MET is taken off, so it can be added to a day's needs without counting rest twice. Null without a saved weight. A rough estimate, not a measurement.
- Discomfort is not shared (Alberto, 2026-12-22): Pollo y Arroz has no use for it.
- The rows are as fresh as the last time EarnBurn was open.

## Adding more data

- **Discomfort** is already in the contract as its own dataset. Sharing it takes a second `publish('discomfort', rows)` in the service, and Pollo y Arroz reading it.
- **A new value or dataset**: add it to the contract (a nullable column or a new dataset does not raise the contract version), release the library, and update it here. The other app ignores what it does not know until it is updated too.
