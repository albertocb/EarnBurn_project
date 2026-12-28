# Seasons: blocks that follow one another

A plan (macrocycle) is a season. Its blocks (mesocycles) run one after
another, in their order. The logic is in `src/training/season.ts`.

## Chaining blocks

When a block is created, "Next Blocks" can add the blocks that follow it.
They copy its split, sessions, exercises, progression, effort and volume ramp;
only the focus and the length change:

| Option | Blocks after the new one |
|---|---|
| Only this block | none (more can be added later) |
| + High reps + Hypertrophy | High-rep hypertrophy 4 wk, Hypertrophy 5 wk |
| + Hypertrophy | Hypertrophy 5 wk |
| + Strength (advanced) | Strength 4 wk |

Every block keeps its deload week. All blocks and their plans are written in
one transaction (`programRepository.addMesocycles`).

The alternating chain puts a lighter, high-rep block between two hypertrophy
blocks, which eases the load on tendons and joints for a few weeks.

## Order and progress

Nothing about progress is stored: it comes from the day statuses.

- A week is done when all its days are completed; a block is done when all its
  calendar weeks are, deload included.
- A block waits while the one before it is unfinished: its first week shows a
  lock and asks before opening ("Open anyway"). A block that already has a
  completed day never waits, so blocks trained side by side before seasons
  existed stay open.
- The Plan tab shows the season when it has two blocks or more: the week of the
  season, one bar segment per block (as long as its weeks, filled with the
  weeks done) and the block being trained.

## Estimated end dates

The Plan tab shows when each unfinished block will end, and the season
(`src/training/endDates.ts`). It is information only: the plan advances by the
sessions done, not by the calendar. Nothing is stored; the dates are worked out
from today each time, so a missed session moves them later.

- The sessions left are the days not completed, block after block, deloads
  included.
- With gym days chosen (Profile → Gym schedule), each one takes one session,
  whether the reminders are on or off. Days count as chosen once one is tapped,
  "These are my days" is pressed or the reminders are turned on; the Monday,
  Wednesday and Friday the app starts with do not count by themselves.
- Today counts unless something was already logged. With reminders on, it also
  stops counting after "Not training today" or once it is too late to go.
- Days off marked ahead (`docs/gym-reminders.md`) take no session, with or without
  chosen gym days.
- Without chosen days, each block's sessions are spread evenly at its sessions a week,
  and the tab says the dates are rough.
