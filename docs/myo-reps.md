# MyoReps

Rules the app follows for MyoReps sets. The code is in `src/training/myoReps.ts`;
`tests/myoReps.test.js` checks these rules. As in `docs/tendon-load.md`, **[E]** marks
what studies show and **[D]** a design choice.

## What a MyoReps set is

1. **Activation set:** 15–20 reps close to failure. [D]
2. **Pause:** a few deep breaths, about 15 s. [D] The rest timer counts up from the
   tick as usual; only its goal (the buzz) is 15 s instead of the exercise's rest.
3. **Mini-sets** with the same weight, usually 3–8 reps each, until the set's total
   is reached. [D]

The set ends at the first of:

| Reason | Rule |
| --- | --- |
| Total reached | Activation plus mini-sets reach today's total (40 to start with) |
| Fatigue | A mini-set comes out under 3 reps |
| Limit | 8 mini-sets done |
| By hand | "End the set here": as soon as technique breaks |

The full rest starts when the set ends. Reaching the total wins over a short last
mini-set: the goal was met.

Where it comes from: Fagerli's Myo-reps, a practitioner method, with an activation
set and mini-sets after 3–5 deep breaths. Studies of rest-pause, its close relative,
find strength and size gains similar to straight sets: Prestes 2019 (6 weeks,
trained subjects; similar 1RM, more leg-press endurance and thigh thickness with
rest-pause) and Enes 2021 (8 weeks, volume equated; similar strength and
hypertrophy, effect sizes slightly favouring rest-pause). [E] No study tested the
numbers above (15–20, 3–8, 40 in all, 8 mini-sets); they are the app's. [D]

## Progression

Overload comes from three places, in this order: [D]

1. **Activation reps:** one more than last time, up to 20 (the grey number offered).
2. **Total:** the next step of 5 above what was done last time, from 40 up to 50.
   41 done asks for 45; 36 done asks for 40 again. Nothing has to be stored: the
   target is read from last session's numbers.
3. **Weight:** once every MyoReps set last time reached 50 in all with 20 in the
   activation, add weight (extra weight on a bodyweight exercise, less assistance
   on an assisted machine) and the total starts over from 40.

Each set compares with the same set last session, so sets can climb apart: after
40 and 27, set 1 aims at 45 and set 2 at 40 again. A set that reaches the top waits
there, at 50, until every set gets there; only then does the weight go up. Lines
about the whole exercise (the prescription, the hint, the options sheet) show the
range, "to 40–45". When last session's set was a straight set, nothing is offered:
its weight was picked for other reps. The same holds the other way: straight sets
after a MyoReps session get no numbers, only the hint to pick a weight for the
planned reps, since 18 reps close to failure say little about sets of 10–15. [D]

## Which exercises

Isolation work, and compound lifts on a machine or a cable, where failing a rep is
safe. [D] Never:

- free-weight compounds (squat, bench press, deadlift, pull-up, dumbbell press);
- hinges and lunges, even on a machine: tired, the lower back or the balance gives;
- Nordic curls (slow lowerings: failing one is a fall with the tendon stretched);
- holds, carries and cardio.

## When

MyoReps is turned on per exercise, for today, from the exercise's options during the
workout. It is offered only before any set of the exercise is ticked, and not: [D]

- on a **deload** week;
- in a **ramp** session: new exercise, variant, or back from a break
  (`docs/tendon-load.md`, sections 1 and 2), where the planned reps are a ceiling;
- while **discomfort** holds the exercise back;
- in weeks at **3 RIR or more**: the block's first weeks stay further from failure.

Sets: one MyoReps set takes the place of two straight sets (3 planned → 2). [D]
Turning it off brings the planned sets back. A swap ends MyoReps: the exercise
that comes in starts as straight sets.

## Storage

A MyoReps set is one `set_entries` row per part, in order, marked in `set_kind`:
`myo-activation`, then one `myo-mini` row per mini-set with the same weight
(migration `0010`). Straight sets and holds leave it empty.

- Read back (`pickRecentPerformances`), the mini-sets fold into their activation
  (`PerformedSet.minis`). Everything that compares sets by position (progression,
  ramps, discomfort advice, typo checks) sees one set per MyoReps set, with the
  activation's weight and reps.
- Weekly tonnage counts every part: the mini-set reps are lifted like any other.
- Records (estimated 1RM) leave mini-sets out.

## Not done yet

- **Planner:** blocks do not plan MyoReps yet; it is chosen during the workout.
  Phase 2 adds a switch on the create screen that plans them on the eligible
  accessories, with the set count above.
- **Per-exercise numbers:** every exercise uses the same protocol (15–20, 40 to 50).
  The draft keeps the protocol per exercise, so a total of its own can come later.

## Sources

- Prestes J, et al. Strength and muscular adaptations after 6 weeks of rest-pause vs.
  traditional multiple-sets resistance training in trained subjects. *J Strength Cond
  Res.* 2019;33(Suppl 1):S113–S121.
- Enes A, et al. Rest-pause and drop-set training elicit similar strength and
  hypertrophy adaptations compared with traditional sets in resistance-trained males.
  *Appl Physiol Nutr Metab.* 2021;46(11):1417–1424.
- Fagerli B. Myo-reps (practitioner method; no peer-reviewed protocol).
