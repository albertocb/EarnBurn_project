# "Still training?"

A workout left open is asked about, and its clock pauses if nobody answers. Before this, the clock ran for as long as the workout stayed open and that time was saved.

## Rules

- **It asks** when both are true: the session is past its usual length plus 15 min, and nothing in the workout was touched for 15 min. The usual length is the median of the sessions saved in the last 8 weeks (under 10 min and over 4 h do not count), or 60 min until there are three.
- **Still training**: the clock goes on with all its time. It asks again after 25 min without activity.
- **I'm done**: opens the workout to check it and save it, with the time up to the last set ticked. The whole time is one tap away, and so is going back to training.
- **No answer in 15 min**: the clock pauses as of the last activity, so the idle time does not count. On coming back, the app offers to keep training or finish.
- It never saves, closes or deletes a workout, and does nothing while the clock is paused by hand.
- On by default; the switch is in Profile. Without permission to notify, it only asks inside the app.

## Where things are

- `src/training/sessionCheck.ts`: pure logic, when to ask and to pause. Tested in `tests/sessionCheck.test.js`.
- `src/store/timerStore.ts`: the clock, with the last activity, the last set, the automatic pause and the review.
- `src/services/sessionCheckService.ts`: the notification and what each answer does.
- `src/services/sessionCheckTask.ts`: reads "Still training" with the app closed (`expo-task-manager`). It has to be defined before the router starts, so the app's entry is `index.js`. Android runs it without screens, maybe while the app is opening: `plugins/withSingleReactHost.js` makes both share one JavaScript context. In case they do not, it reads the saved workout again before acting, and it must not import the database.
- `src/hooks/useSessionCheck.ts`: notices activity, asks inside the app and applies the answers.
- `src/components/SessionReviewCard.tsx`: the card on the workout after "I'm done".

## Details

- Nothing depends on a timer that has to survive: the pause is worked out from saved times and dated back when the app opens, however late.
- The notification is rescheduled whenever the workout is touched. It carries the time of the last activity (`askedAbout`), so an answer that arrives late or twice changes nothing.
- Android can delay it by several minutes unless the app may set exact alarms (see `gym-reminders.md`).
