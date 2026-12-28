# Gym reminders

Two local notifications on each gym day, so leaving for the gym is not a rush:

- **Get ready** (`prepare`): session start − trip − time to get ready. "Today is Push B. Bag, water, towel. You leave at 09:45."
- **Leave now** (`leave`): session start − trip.

For a session at 10:00, with the default 15 min trip and 15 min to get ready, they go off at 09:30 and 09:45. There is no default start time: it shows as 00:00, and until one is picked no reminder is scheduled, today is never counted as skipped for being late, and no start time is shared with Pollo y Arroz. The first press on the start time goes to 12:00.

## Where things are

- `src/training/gymReminders.ts`: pure logic. Reminder times, the sessions still to do (`upcomingSessions`) and which reminder falls when (`planReminders`). Tested in `tests/gymReminders.test.js`.
- `src/store/gymScheduleStore.ts`: the schedule (days, start, trip, time to get ready, on/off), kept on the device like the language.
- `src/services/gymReminderService.ts`: talks to `expo-notifications`. Creates the "Gym reminders" channel, asks for permission, and replaces the scheduled reminders.
- `src/hooks/useGymReminderSync.ts`: reschedules on start, when the schedule, plan or language change, and each time the app is opened or left.
- `src/components/TodaySessionCard.tsx`: today's session on the Plan tab, with "Not training today" and its undo.
- `app/gym-schedule.tsx`: the "Gym schedule" screen, opened from Profile.
- `app/days-off.tsx`: the calendar of days off, opened from "Gym schedule"; its logic is `src/training/daysOff.ts`.

## Rules

- The plan stores sessions in order (`dayOfWeek` is 0..n−1, not a weekday), so the athlete picks the weekdays here. Each gym day takes the next session not yet logged, so a missed day moves its session on.
- Reminders are scheduled as dated notifications for the next 14 days, not as weekly repeats: each one names that day's session. Rescheduling replaces every notification whose id starts with `gym-`.
- A day already trained gets no reminders. Three hours after today's start with nothing logged, today counts as skipped and its session goes to the next gym day.
- **"Not training today"** does the same at once: no more reminders today, and the session goes to the next gym day. It is stored as `skippedDay` in the schedule, so it expires with the day. Undo brings back the session and the reminders still ahead. The card shows on gym days until the session is logged or those three hours pass. A workout logged anyway wins over the mark.
- Android: notifications need permission (Android 13+). `expo-notifications` sets exact alarms only when the app may (`SCHEDULE_EXACT_ALARM`, off by default on Android 14+ for new installs); otherwise Android can delay a reminder by several minutes. The screen links to the system page to allow it. Scheduled reminders are restored after a reboot by `expo-notifications`.

## Days off

Days the athlete already knows they will not train (holidays, a trip), marked ahead in a calendar by months, up to a year on: one by one, or tapping the first and the last of several.

- Only the dates are kept, as `daysOff` in the schedule, so they travel in the backup. The app never asks why. Days older than last month are dropped when the marks change.
- The weekly gym days stay as they are; a day off is an exception to them. It has no reminders and no card on the Plan tab, and its session waits for the next gym day.
- The estimated end dates pass over them, also when no gym days are chosen (`docs/season.md`).
- Pollo y Arroz sees them as `rest`, like any day without a session.
- Training on a day off anyway counts as on any other day.
- Public holidays are not marked automatically: they depend on the place and are not always days off.
