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
