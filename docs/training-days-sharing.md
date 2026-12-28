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
- `src/hooks/useTrainingDaysSync.ts`: publishes on start, when the plan, schedule, language or profile change, when today is skipped or that is undone, when days off change, when a workout is saved, and on opening and leaving the app.

## Rules

- One row per day, from 7 days ago to 28 ahead; each publication replaces them all.
- Days ahead follow the gym reminders (`docs/gym-reminders.md`): each gym day takes the next session not yet logged. Three hours after today's start with nothing logged, today is `skipped`; with "Not training today" on the Plan tab, at once. Undoing it makes the day `planned` again, and a workout logged anyway wins.
- A day off marked ahead is `rest`, before and after it goes by, and takes no session.
- Days gone by are what was logged. A gym day with nothing logged is `skipped`, using the current schedule: past schedules are not kept.
- **Without a gym schedule** (its switch off) the days ahead have no row, and today has none until it is trained: unknown is not rest.
- A day without a session stays in the block and week of the last session, or of the next when there is none before.
- `estimated_duration_min`: the real length once trained; before, the median of the last 8 weeks (deloads against deloads when there are any). Clocks under 10 min or over 4 h are ignored.
- `estimated_kcal`: what the session adds above rest, so it can be added to a day's needs without counting rest twice.
  - Spent: weight × (warm-up MET × warm-up + 3.5 MET × lifting), in hours. The values come from the [Compendium of Physical Activities](https://pacompendium.com/conditioning-exercise); 3.5 is lifting with multiple exercises, 8-15 reps.
  - The warm-up is as hard as the athlete says in Profile, while sharing is on: light 3.5 (calisthenics), moderate 5 (elliptical, or rowing under 100 W; the default), hard 7.5 (rowing at 100-149 W). It applies to every session.
  - Minus rest: Mifflin-St Jeor from the weight, height, age and sex in Profile; 1 kcal per kg and hour while the sex is not set.
  - The warm-up is stored with each session since migration 0012; before that, the app's 10-minute countdown is assumed.
  - Null without a saved profile. A rough estimate, not a measurement.
- Discomfort is not shared (the owner's choice, 2026-12-22): Pollo y Arroz has no use for it.
- The rows are as fresh as the last time EarnBurn was open.

## Adding more data

- **Discomfort** is already in the contract as its own dataset. Sharing it takes a second `publish('discomfort', rows)` in the service, and Pollo y Arroz reading it.
- **A new value or dataset**: add it to the contract (a nullable column or a new dataset does not raise the contract version), release the library, and update it here. The other app ignores what it does not know until it is updated too.
