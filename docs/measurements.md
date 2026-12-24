# Body measurements

Profile → **Body measurements** keeps tape measurements, to tell muscle from
fat when the scale cannot: an arm that grows over a waist that holds is
progress even at the same weight. They are information for the athlete.
**Nothing in the plan changes because of a measurement.**

## What is measured

Neck, shoulders, chest, waist, hips, and left and right arm, forearm, thigh
and calf. All are optional. Places, ranges and muscles are in
`src/training/measurements.ts`; the guide to each one is `measure.guide.*` in
`src/i18n`.

The arm is measured flexed and everything else relaxed. The conditions are
always the same: in the morning, before training, tape touching the skin
without squeezing it. General technique:
[topendsports.com](https://www.topendsports.com/testing/tests/girths.htm).

## Values that make no sense

A value outside the range of its site is marked in red, with the range, under
that measurement as soon as the box is left or the keyboard closed, never while
it is being typed. Save refuses the day until it is corrected.

## How it is read

- **Tape error.** A change of up to 1 cm is shown with "may be just the tape".
  This is a round, cautious figure and not a measured one.
- **Start of the block.** The first day trained of the block trained last; it
  is not stored. The change starts from the measurement closest to that day,
  before or after, and its date is always shown.
- **Sides.** Left and right are compared on the newest day both were measured.
- **Weekly sets** (`src/training/muscleSets.ts`). A set counts 1 for the main
  muscle of the exercise (the first of `primaryMuscles`) and 0.5 for the
  others, the "fractional" count of
  [Pelland et al.](https://sportrxiv.org/index.php/server/preprint/view/460).
  A MyoReps set counts 2, the straight sets it replaces. Warm-ups and cardio
  do not count. The average runs between the two measurements compared.
- The neck and the waist are compared with no muscle. The chest is compared
  with the back too, since the tape goes around both.

## Reminder

One local notification, off until turned on. It comes 4 weeks after the last
measurement, or the day after a block ends if that is sooner and at least 2
weeks have passed. It fires at 9:00 and repeats weekly until something is
measured. Nothing is scheduled before the first measurement. Rules:
`src/training/measurementReminder.ts`.

## Storage

Table `body_measurements` (migration 0013): one value in centimetres per local
day and place. Backups carry it like any other table, and a backup from before
it existed restores with none. The reminder switch is in `earnburn.settings`,
also in the backup. Not shared with Pollo y Arroz yet.
