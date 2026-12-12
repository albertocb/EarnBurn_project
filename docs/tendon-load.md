# Tendon and joint load

Final rules for the load-safety features planned in `docs/tendon-load-roadmap.md`
(phase 1, research). Every source in [Sources](#sources) was read at least as its
abstract, and the claims below match what it says. The app does not diagnose and
does not promise to prevent injuries: no strength exercise has been shown to
prevent tendinopathy (Peters 2016 found only limited evidence, for long-term
balance training).

Labels: **[E]** Evidence: the number comes from, or is directly supported by, a
study. **[D]** Design choice: consistent with the evidence, but no study tested it.

Where the rules live: sections 1 and 2 in `src/training/loadRamp.ts`; sections 3,
4 and 8 in `src/training/discomfort.ts` and `src/training/discomfortRules.ts`; the
holds of sections 5 to 7 in `src/training/holds.ts`. All are shown on the workout
screen. The discomfort history (Profile → Discomfort, `app/discomfort/history.tsx`)
shows every report by session and, per zone, what the section 3 rules apply today.
The plan generator places the holds a block chooses (section 6's days and order):
`planHolds` in `src/services/planningService.ts`, described in
`docs/planning-consistency.md`.

## 1. Return after a break

### What is known

| Situation | Tendon | Strength | Source |
| --- | --- | --- | --- |
| 3 months of isometric knee extension training, then 3 months back to daily life (untrained men) | Stiffness gain back to baseline at 2 months; muscle CSA at 1 month | Unchanged for the 3 months | Kubo 2010 |
| Same design, plantar flexors | +50 % stiffness gain back to baseline at 1 month (first check) | — | Kubo 2012 |
| Unilateral limb suspension, young men | Patellar tendon stiffness −10 % at 14 d, −29 % at 23 d | Knee extension −15 % at 14 d, −21 % at 23 d | de Boer 2007 |
| Bed rest 20 d | Knee extensor tendon stiffness −29 % and −33 %; plantar flexors −13 % (p = 0.054) | MVC −15 % | Kubo 2004, Kubo 2000 |
| Bed rest 90 d | Gastrocnemius tendon −58 % (−37 % with exercise every third day) | — | Reeves 2005 |
| Leg cast 14 d, young and older men | Patellar tendon stiffness about −20 % | — | Couppé 2012 |
| Leg cast 14 d, men aged 60–80 | Stiffness "only marginally reduced"; collagen synthesis down | — | Dideriksen 2017 |
| Leg cast 14 d, young men | Achilles CSA and collagen turnover unchanged | Calf −9 %, still −8 % after 2 weeks back | Christensen 2008 |
| Elite rugby and American football | — | Kept for up to 3 weeks; −14.5 % after 7.2 weeks on average | McMaster 2013 |
| Meta-analysis, 103 studies | — | Loss grows with duration; smaller in recreational athletes than in inactive people; larger over 65 | Bosquet 2013 |

What this means for the app:

1. **A gym break is not unloading.** In Kubo's detraining (people back to daily
   life) the tendon lost the training gain but did not fall below its untrained
   level. Daily activity keeps the habitual level (in Arampatzis 2007 a low-strain
   protocol gave no more stimulus than daily life). Bed rest, suspension and casts
   go below baseline within 2 weeks: they are the worst case.
2. **The risk is the mismatch.** Strength stays while tendon stiffness falls
   (Kubo 2010), so the old weight still feels doable before the tendon is ready.
   Cook & Purdam 2009 name the detrained athlete returning to load as prone to
   reactive tendinopathy. Malliaras 2015 report the same after holidays and
   off-seasons, and flag absences longer than 2–3 weeks ("it may be less in some
   people").
3. **No study tested a load reduction for returning to lifting.** The NSCA/CSCCa
   return guideline (Caterisano 2019) is about conditioning in college athletes.
4. **Correction to the roadmap.** Dideriksen 2017 studied men aged 60–80. In young
   men, 14 days of full unloading already lowered stiffness by 10–20 % (de Boer 2007,
   Couppé 2012). The 14-day threshold stays, for other reasons: a gym break is not
   unloading, strength holds for about 3 weeks (McMaster 2013; Mujika & Padilla
   2000), and clinicians flag absences of 2–3 weeks (Malliaras 2015).

### Rule

Count the days since the exercise was last logged (`LastPerformance`).

| Days without the exercise | Session 1 | Session 2 | Session 3 | Session 4 | Basis |
| --- | --- | --- | --- | --- | --- |
| Less than 14 | As planned | — | — | — | [D], fits [E] above |
| 14–27 | −10 % | Previous weight | — | — | [D] |
| 28–55 | −20 % | −10 % | Previous weight | — | [D] |
| 56–179 | −30 % | −20 % | −10 % | Previous weight | [D] (roadmap: 3 steps) |
| 180 or more | Treat as a new exercise (section 2); ignore the old weight | — | — | — | [D] |

- **Previous weight** is the working weight logged before the break; the ramp keeps
  it as its target, and percentages are taken from it. After the ramp, normal
  progression resumes. If the planned RIR cannot be met at the previous weight,
  stay at the current weight and progress normally. [D]
- **During a ramp session the RIR target is a ceiling, not a goal:** do the planned
  reps and stop, even if it feels easy. [D] This replaces the roadmap's
  "−30 % and RIR +2", which counts twice: 30 % below a weight lifted at the target
  RIR is already far from failure.
- **Why 4 steps from 56 days:** strength is about 15 % down after 7 weeks
  (McMaster 2013) and the tendon's training gain is gone after 1–2 months
  (Kubo 2010, 2012). Steps of 10 % avoid a jump. [D]
- **Gaps inside the ramp:** a new gap of 14 days or more starts a new ramp from the
  matching row, from the last weight before that gap (more cautious than keeping
  the old target). This fits the protection of a light bout fading between 2 and
  3 weeks (Chen 2012). [D]
- Round down to 2.5 kg (5 lb) steps, or 0.5 kg (1 lb) under 20 kg (45 lb); the
  last step is the previous weight exactly. In a deload week the deload advice
  applies instead (it is already lighter). [D]
- **Bodyweight exercises:** cut reps by the same percentage, or add the same
  percentage of assistance on an assisted machine. With added weight, take it off
  first. [D]
- Optional, not implemented yet (needs the zones of section 8): if another exercise
  with the same primary zone was logged in the last 14 days, use at most the 14–27
  row: the tendon was loaded and only the movement is rusty. [D]

## 2. New or changed exercises

What is known:

- The first bout of an unaccustomed exercise causes more muscle damage, and that
  bout protects the next ones: the repeated bout effect (McHugh 2003). After a
  damaging bout the protection lasts at least 6 months and is gone by 9–12 months
  (Nosaka 2001). [E]
- A light first bout protects too. Eccentrics at 10 % of MVC protected against a
  harder bout 2 days later (Lavender & Nosaka 2008). The protection was as strong
  at 1 week as at 2 days, smaller at 2 weeks and gone at 3 weeks (Chen 2012). [E]
- A changed range of motion transfers only part of the protection: short-range
  eccentrics gave 50–70 % protection against long-range eccentrics (Nosaka 2005). [E]
- Tendon: reactive tendinopathy follows "a burst of unaccustomed physical activity"
  (Cook & Purdam 2009). No study tested a ramp for new exercises. [E]

Rule:

| Case | Session 1 | Session 2 | Session 3 | Basis |
| --- | --- | --- | --- | --- |
| Never logged (including the one that comes in with a swap) | Planned RIR +2 | Planned RIR +1 | As planned | Lighter first session [E]; step sizes [D] |
| Last logged 180 days ago or more | Same as never logged | | | [D] |
| Last logged 14–179 days ago | Section 1 table only | | | [D] |
| Variant: same pattern (and plane, for Push and Pull) and same first primary muscle as an exercise logged in the last 14 days | Planned RIR +1 | As planned | — | Partial transfer [E]; steps [D] |

- **Correction to the roadmap:** "not done in 8 weeks" is not a repeated-bout window
  (muscle protection lasts months). It matches the tendon detraining window, which
  section 1 already covers with a bigger reduction. "New" should mean no history.
  Never apply sections 1 and 2 together; use the more cautious one. [D]
- The three sessions should fall within 14 days (Chen 2012). If 14 days or more
  pass between them, section 1 takes over from the last weight. [D]
- "Variant" uses the catalog's `pattern` and `primaryMuscles[0]`, which do not tell
  horizontal from vertical pulls (a row after pull-ups counts as a variant). [D]

## 3. Discomfort scale and rules

### The pain-monitoring model (Silbernagel et al. 2007)

Randomised trial, 38 patients with Achilles tendinopathy. Those who kept running and
jumping under the model did as well at 12 months as those who stopped for 6 weeks.
The rules, as written in the paper [E]:

- Scale: VAS 0–10, where 0 is no pain and 10 the worst pain imaginable.
- **During** exercise, pain may reach 5.
- **After** exercise, pain may reach 5 but should have subsided **by the following
  morning**.
- Pain and stiffness may **not increase from week to week**.

Silbernagel's later teaching version (2016 course handout) adds zones (0–2 safe,
2–5 acceptable, 5–10 high risk) and allows morning-after pain up to 5. The app
uses the 2007 rule (back to normal by the next morning): it is stricter and easier
to ask. [D]

Related: Malliaras 2015 (patellar tendinopathy) judge load by the 24-hour response.
If pain on a fixed test is back to baseline within 24 hours, the load was
tolerated; if it is worse, it was too much. Some authors accept 3–5/10 during
exercise; they call 3/10 or less "minimal". [E]

### The three buttons

Words map to numbers inconsistently: "mild" was 1–4 in cancer pain (Serlin 1995)
and 5 or less, or 3 or less, in chronic musculoskeletal pain depending on the
person (Boonstra 2016). The buttons must therefore show their meaning.

| Button (en / es) | 0–10 | Text under the button | Model zone | Basis |
| --- | --- | --- | --- | --- |
| Mild / Leve | 1–3 | You notice it; it doesn't change how you move | Minimal | Cut-points [D]; "minimal" ≤ 3 [E] |
| Moderate / Moderada | 4–5 | Clearly there, but your form is fine | Acceptable (≤ 5) | Limit of 5 [E] |
| Severe / Fuerte | 6–10 | It changes how you move, or you want to stop | Above the model | [E] |

### Rules

"Freeze" means no increase in weight, reps or sets (holds included) on exercises
whose **primary** zone (section 8) is the reported one.

| Signal | App response | Basis |
| --- | --- | --- |
| Mild during the exercise, fine the next morning | Save it; no change | Inside the model [E] |
| Moderate during the exercise, fine the next morning | Save it; no weight increase next time on that zone | Allowed by the model [E]; hold [D] |
| Severe during the exercise | Suggest stopping that exercise today; freeze, and −20 % next time | Above 5 [E]; −20 % [D] |
| Not back to normal the next morning, or worse the next day (any level) | Freeze, and −20 % or one set fewer next time | Next-morning and 24-h rules [E]; size [D] |
| Morning pain or stiffness worse than the week before | Freeze, and −20 % | Week-to-week rule [E] |
| Same zone reported in 2 sessions in a row | Freeze | [D] |
| Zone clear for 2 sessions in a row (no report, next morning fine) | Unfreeze; return with the 14–27 row of section 1 (−10 %, then previous weight) | [D] |
| Still there after 14 days of reduced load, or worse for 2 weeks in a row | Suggest seeing a physiotherapist | [D] |
| Any red flag below | Stop and suggest medical care; same day for a possible rupture | [E] |

**Red flags** (shown as plain advice, not a diagnosis):

- Sudden sharp pain, often with a snap, or the feeling of being hit in the back of
  the leg; a ruptured Achilles can still let you walk (Boyd 2015). Suspected
  ruptures are referred the same day; some only show as a swollen ankle or calf
  (NHS Lothian RefHelp). [E]
- Pain at rest or at night that does not depend on load, or swelling with heat,
  redness or fever. Tendon pain comes with load and is rarely felt at rest
  (Malliaras 2015; Cook 2016); non-mechanical pain should be referred
  (Malliaras 2015). [E]
- Numbness, tingling or pain spreading down an arm or leg; a joint that locks or
  gives way. [D] (standard caution; no tendon source)

Rehabilitation takes 12 weeks to 6 months (Silbernagel 2007), recovery up to a year
(Silbernagel & Crossley 2015) [E]: the app's job is to send people early, not to treat.

**How the app applies these rules** (`src/training/discomfortRules.ts`). All [D]:

- A zone's sessions are those that logged an exercise with it as a primary zone, plus
  those with a report on it. Reports and logged exercises of the last 8 weeks are read.
- "Pause" is the "freeze" above: last time's numbers, and the advice to add weight or
  reps is replaced by one naming the zone and the reason. On a deload week the deload
  advice still shows.
- The 20 % comes off once per exercise, on its first session after the signal (the
  numbers in the boxes are already lowered; the advice offers one set fewer instead).
  After that the pause holds the lowered numbers.
- The answer about the next morning, given at the start of the following session, and
  a "worse than last week" morning report change that same session's numbers.
  Reports made during a session count from the next one, except "severe", which shows
  a card on that exercise to stop it today, with a button that marks it as not done.
- Two sessions in a row that load the zone with nothing reported end a pause. If the
  load was reduced, each exercise comes back in two sessions: 10 % below its weight
  from before the first signal, then that weight.
- A physiotherapist is suggested when a zone is still reported 14 days or more after
  its pause began, or when it was worse (the next morning, or in the morning) twice, at
  least 7 and at most 21 days apart, the last time in the past 14 days. The card
  shows the warning signs on request; they also show when "severe" is picked.
- "Somewhere else" is only saved.

## 4. Early signs

| Sign (roadmap) | Support | Verdict |
| --- | --- | --- |
| Pain in one spot of a tendon, not diffuse like muscle soreness | Hallmark of patellar tendinopathy: pain localised to the lower pole of the kneecap (Malliaras 2015). Tendinopathy: pain with activity and localised tenderness (Magnusson 2010). Tendon pain stays localised and linked to load (Cook 2016) | Confirmed [E] |
| Morning stiffness or pain | Recorded daily in the pain-monitoring model and used in its week-to-week rule (Silbernagel 2007) | Confirmed as a monitoring signal [E] |
| Pain at the start that eases with warm-up and is worse afterwards or the next day | "Warm-up" phenomenon and more pain the day after jumping and landing (Malliaras 2015) | Confirmed [E] |

These describe established tendinopathy; using them as early warnings is untested. [D]

**How long a reactive tendon takes to settle:** no study measures it. Cook & Purdam
2009 say it can return to normal if the overload is reduced enough or there is
enough time between loading sessions, sometimes just "a day or two between high"
loads. Collagen precursors peak about 3 days after a hard bout. Malliaras 2015 keep
very irritable tendons on isometrics only for "a few weeks (sometimes longer)". The
app's 14-day window before suggesting a physiotherapist is [D].

**Check-in questions** (always with "Skip"). Ask the morning question at the start
only if a zone was reported in the last 14 days, to keep friction low. [D]

| When | English | Spanish | Answers |
| --- | --- | --- | --- |
| Start | Any stiffness or pain this morning? | ¿Rigidez o dolor esta mañana? | No / Yes → zone → Better, same or worse than last week |
| Start | Pain in one exact spot, not like normal soreness? | ¿Dolor en un punto concreto, no como unas agujetas? | No / Yes → zone |
| During (after a report) | Did it ease as you warmed up? | ¿Se fue al calentar? | Yes / No |
| Next session | Your knee from last time: was it back to normal the next morning? | La molestia de la rodilla de la última vez: ¿estaba bien a la mañana siguiente? | Yes / No, the same / No, worse |

## 5. Exercises

Classes: **(a)** tendon adaptation in healthy adults; **(b)** injury prevention in
athletes; **(c)** rehabilitation only; **(d)** extrapolation.

| Exercise | Zone | Class | Studied protocol and result |
| --- | --- | --- | --- |
| Isometric knee extension (machine) | Patellar and quadriceps tendon | (a) | 70 % MVC, 4 × 20 s, 1 min rest, 4 days/week, 12 weeks, n = 8: stiffness up; 1-s contractions with the same volume did not change it (Kubo 2001) |
| Isometric plantar flexion (machine, or Smith against pins) | Achilles | (a) | 90 % MVC, 5 sets × 4 × 3 s with 3 s rest, 4 days/week, 14 weeks: stiffness +57 % (Bohm 2014), tendon-aponeurosis +16 % (Albracht 2013). 55 % MVC: no change (Arampatzis 2007). 1 s on, 1 s off: smaller effect (Arampatzis 2010). 12-s holds: +25 % (Bohm 2014) |
| Heavy dynamic lifts (squat, leg press, knee extension, calf raise) at 70 % or more | All lower-limb tendons | (a) | Meta-analyses: high intensity SMD 0.90 vs low 0.04; contraction type does not matter; over 12 weeks tended to work better (Bohm 2015); high-strain protocols best (Lazarczuk 2022). Heavy knee extension 9 weeks: patellar stiffness +24 % (Seynnes 2009); 12 weeks: stiffness and CSA up (Kongsgaard 2007). **The app's main lifts are already in this range** |
| Heavy slow resistance (squat, leg press, hack squat) | Patellar | (c) | RCT in patellar tendinopathy, 12 weeks: good short- and long-term results; tendon mechanical properties unchanged (Kongsgaard 2009). Load and tempo details (often quoted as 15RM to 6RM, 3 s down and 3 s up) not checked in the full text |
| Spanish squat | Patellar | (d) | Only tendon strain measured with ultrasound in 4 healthy people (Basas 2023); used in rehabilitation on expert opinion. No outcome trials found |
| Wall sit | Patellar | (d) | No tendon studies found |
| Isometric knee extension for pain, 5 × 45 s at 70 % | Patellar | (c) | Pain relief for 45 min in 6 volleyball players (Rio 2015); not better than isotonic exercise in later trials (van Ark 2016; Clifford 2020). Not the purpose here |
| Nordic hamstring curl | Hamstring muscle | (b) | 10-week progression, then weekly: injuries RR 0.29 (Petersen 2011); 25 sessions in 13 weeks: OR 0.28 (van der Horst 2015); meta-analysis RR 0.49 (van Dyk 2019). Prevents muscle strains; no tendon data |
| Copenhagen adduction | Groin | (b) | One exercise, 3 levels, 3 times/week in pre-season (6–8 weeks), then once a week (28 weeks): groin problems OR 0.59 (Harøy 2019) |
| Rotator cuff isometrics | Shoulder | (c) | Two rehabilitation trials; not better than isotonic exercise, nor than ice in acute cases (Clifford 2020) |
| Shoulder programme (band external rotation, scapular strength, mobility) | Shoulder | (b) | 3 times/week as warm-up, one season: shoulder problems OR 0.72 in handball (Andersson 2017). Dynamic, not isometric |
| Eccentric decline squats and calf eccentrics with stretching, as prevention | Patellar, Achilles | (b), negative | No fewer injuries; more injuries in players with abnormal patellar tendons (Fredberg 2008) |
| Dead hang, farmer carry, deadlift top hold, plate pinch | Fingers, wrist, elbow | (d) | No tendon or prevention studies found. Elbow isometrics exist only as rehabilitation (2 lateral elbow trials in Clifford 2020) |
| Back exercises | Lower back | — | No tendon-specific evidence found |

## 6. Holds programming

| Item | Value | Basis |
| --- | --- | --- |
| Protocol A | 4 × 20 s at about 70 % MVC, 1 min rest | [E] Kubo 2001 (knee only) |
| Protocol B | 5 sets × 4 contractions of 3 s at about 90 %, 3 s rest between contractions | [E] Arampatzis, Bohm, Albracht (Achilles only) |
| Rest between sets in B | 1–2 min | [D] |
| Which protocol | Calf: B. Knee: A (tested) or B (extrapolated) | [D] |
| Data model | A: `reps` 1, `hold_seconds` 20. B: `reps` 4, `hold_seconds` 3 (roadmap said 4–5) | [E] |
| Days per week | 4 in every study; 2–3 untested for holds | [E] 4; [D] 2–3 |
| Length | 12 weeks or more (12–14 in the studies) | [E] |
| After stopping | Gains fade in 1–2 months | [E] Kubo 2010, 2012 |
| Order | After the main lift of that region, before its accessories | [D] |
| Same tendon again | At least 1 day between hold sessions for the same tendon when the week allows; never 3 days in a row | [D] |
| Deload | Halve the sets (A: 2 × 20 s; B: 2 sets), keep the seconds, use the deload effort | [D] |

- **Order.** No study combined holds with a main lift. The stimulus is tendon strain
  (Arampatzis 2007; Bohm 2014), so the muscle must still pull hard: before the main
  lift the holds would tire it, and at the very end a tired muscle gives the weakest
  stimulus. Engineered ligaments stop responding after about 10 min of loading and
  need about 6 h (Baar 2017), which would favour a separate session (d, untested).
- **Rest between sessions.** Collagen synthesis peaks about 24 h after exercise and
  stays up for about 3 days; breakdown peaks earlier (Magnusson 2010; Miller 2005;
  Langberg 1999). Recovery itself has not been studied (Magnusson & Kjaer 2019), and
  the studies trained 4 days a week, so some back-to-back days were tolerated. [E]
- **Deload.** One lighter week cannot undo an adaptation that takes 1–2 months to
  fade (Kubo 2010, 2012), so the usual deload rule is safe. [D]

## 7. Intensity by RPE

What is known [E]:

- In short isometric contractions, effort ratings rise with % MVC, but people asked
  for an effort level produce less force than it implies: at RPE 6–9, peak knee
  torque was below the matching % MVC (Pincivero 2003). Ratings also change with
  knee angle (Pincivero 2018) and age (Pincivero 2011). RPE alone tends to
  underload heavy holds.
- Hold time is a better anchor. Malliaras 2015 set 70 % MVC on a knee extension
  machine as "the resistance that can be held for 45 seconds". The endurance-time
  meta-analysis (Frey Law & Avin 2010) gives time = b0 × f^b1 seconds (f = fraction
  of MVC); knee b0 19.38, b1 −1.88 → about **38 s at 70 %**; ankle b0 34.71,
  b1 −2.06 → about **72 s at 70 %** (computed here). The same knee curve gives
  19 s at 100 %, which no one can hold, so the app does not use it above about
  80 % [D].
- No study reports the RPE of a 20-s hold at 70 % or a 3-s hold at 90 %.

Rule:

| Protocol | How to pick the load | Effort shown | Basis |
| --- | --- | --- | --- |
| A, 20 s (about 70 %) | A load you could hold for about 40 s: twice the set | End of the first hold about RPE 7, last hold about 8; steady, no shaking | Anchor [E]; RPE [D] (roadmap: 8) |
| B, 3 s (about 90 %) | Near-maximal push or hold, keeping the angle | RPE 9–10, no shaking | [D] (roadmap: 9). RPE 9 alone likely gives less than 90 % [E] |
| Shaking during the hold | Too heavy: lower it | | [E] Malliaras 2015 |
| Progression, A | When the last hold is RPE 7 or less, add the smallest increment. Optional check every 4 weeks: if the load can be held over 45 s, add weight | | [D] |
| Progression, B against pins | Nothing to weigh: log effort only | | [D] |

### How the app applies sections 5 to 7

- **Catalog.** Five holds carry a `hold` protocol in `src/data/exercises.ts`:
  - Isometric knee extension: protocol A, 4 × 20 s, 60 s rest. [E]
  - Isometric calf raise: protocol B, 5 sets of 4 × 3 s, 3 s apart, 90 s rest. [E]
    The rest is [D].
  - Dead hang and farmer carry: 3 sets of 20–40 s. Deadlift top hold: 3 sets of
    10–20 s. Rest 90–120 s. All of these are [D]: they have no studies, and the
    app says so under the exercise.
- **Logging.** A hold's row takes weight and seconds. A set is saved with its
  contractions in `reps` and the seconds of each in `set_entries.hold_seconds`
  (migration 0009). The plan needs no seconds of its own: they come from the
  catalog protocol.
- **Countdown.** It starts with 3 s to get into position, then buzzes when each
  hold starts and ends. A fixed hold counts down; a grip hold counts up to the top
  of its range, with a buzz at the bottom of it. At the end the set is ticked and
  the rest starts. Stopping early keeps what was held: the seconds of a single
  hold, or the whole contractions of protocol B. [D]
- **Progression.** A fixed hold keeps its seconds, and the screen compares the
  heaviest weight today with last time: "+2.5 kg" or "+0 kg". A grip hold adds
  seconds until every set reaches the top of its range, then adds weight and starts
  again from the bottom (double progression, as with reps). [D]
- **First sessions and breaks.** A hold never done before follows section 2. Its
  extra reps in reserve become points of RPE below the effort shown (RPE = 10 −
  RIR). A return after a break lowers the weight and keeps the seconds. A
  bodyweight hold with no extra load is held for less time instead. [D]
- **In the plan.** A block gets holds through its exercise selection. The
  "Tendon holds" switch adds the knee and calf holds, and the exercise list offers
  all five. The generator puts them on the leg days, after the main lifts and
  before the accessories, on at most 4 days a week. With 5 or more sessions on
  Full Body they go on every other session. The create screen says how many days
  that comes to, and that the studies held on 4 (fewer is untested). [D]
- **Grip holds go on the leg days too.** Their hinge is the main lift that loads
  the grip, and pulling days already put a lot of load on the elbow. They go one a
  day, in turns. [D]
- **Length.** One block lasts 5 to 9 weeks with its deload; the 12 weeks or more of
  the studies need the switch on in the next blocks too, and the hint says so. [D]
- **Swaps.** A hold can also come in by swapping an exercise for one of the same
  muscle, for example a leg extension for the isometric knee extension, in the
  week view or during the workout. It then brings its own sets (halved on a
  deload) and its own rest. A planned hold can be swapped out the same way.
- **Elsewhere.** Holds are left out of the estimated 1RM and of weekly tonnage.
- **Not in the app: Copenhagen adduction.** It has evidence for preventing groin
  problems (section 5, class b). The sets and reps of Harøy 2019 could not be
  checked in the full text, and it is counted in reps, so it would need a slot of
  its own. Left for later.

## 8. Body zones and pattern → zone map

**Base:** the 9 regions of the Nordic Musculoskeletal Questionnaire (Kuorinka 1987):
neck, shoulders, upper back, elbows, wrists/hands, lower back, hips/thighs, knees,
ankles/feet. It is validated for symptom surveys, not for gym use. [E] **Added:**
chest and lower leg, which the NMQ lacks; left and right for paired zones. [D]

The user taps the figure to pick a **region** (the rules use regions), then
optionally a **spot** (saved for the history and for the "one exact spot" sign). [D]

| Region | Side | Spots (F front view, B back view) |
| --- | --- | --- |
| Neck | — | — |
| Shoulder | L/R | Front (biceps tendon) F; top and outside (rotator cuff) F/B; back B |
| Chest | L/R | Near the armpit (pectoral tendon) F |
| Upper back | — | — |
| Elbow | L/R | Outside (lateral epicondyle) B; inside (medial epicondyle) F; front (biceps tendon) F; back (triceps tendon) B |
| Wrist/hand | L/R | Wrist; fingers and palm (finger tendons) |
| Lower back | — | — |
| Hip/thigh | L/R | Groin (adductors) F; front of hip (hip flexors) F; side of hip (gluteal tendons) B; sit bone (upper hamstring tendon) B; front of thigh F; back of thigh B |
| Knee | L/R | Above the kneecap (quadriceps tendon) F; below the kneecap (patellar tendon) F; inside; outside; back B |
| Lower leg | L/R | Shin F; calf B |
| Ankle/foot | L/R | Achilles B; heel and sole; front of ankle F |
| Other | — | Free text; saved only |

**Zones by pattern.** Each catalog exercise lists its own primary and secondary
zones (`zones` in `src/data/exercises.ts`), set from this table and checked by a test. [D]

| Pattern | Primary zones | Secondary zones |
| --- | --- | --- |
| Squat | Knee, hip/thigh, lower back | Ankle/foot; shoulder, elbow, wrist when holding a barbell |
| Lunge | Knee, hip/thigh (incl. groin, front of hip) | Ankle/foot; wrist/hand with dumbbells |
| Hinge (deadlift, RDL, good morning) | Lower back, hip/thigh (sit bone, back of thigh) | Wrist/hand, elbow (grip); upper back; knee |
| Hinge (hip thrust, pull-through) | Hip/thigh | Lower back, knee |
| Push, horizontal (bench, dips, fly) | Chest, shoulder (front), elbow (back) | Wrist/hand |
| Push, vertical (overhead press) | Shoulder, elbow (back) | Wrist/hand, upper back, lower back |
| Pull, vertical (pull-up, pulldown) | Shoulder, elbow (front, inside), upper back | Wrist/hand (grip) |
| Pull, horizontal (rows, face pull) | Upper back, shoulder (back), elbow (front) | Wrist/hand; lower back on bent-over rows |
| Carry (sled push or drag) | Knee, lower leg, ankle/foot | Hip/thigh, wrist/hand |
| Carry (farmer) | Wrist/hand, elbow, shoulder | Upper back, lower back |
| Isolation | By first primary muscle: Quadriceps → knee; Hamstrings → hip/thigh (back, sit bone) and knee (back); Calves → lower leg and ankle/foot (Achilles); Glutes, Hip Flexors → hip/thigh; Biceps, Brachialis → elbow (front) and shoulder (front); Triceps → elbow (back); Front, Side, Rear Delts, Rotator Cuff → shoulder; Chest → chest and shoulder (front); Lats → shoulder and upper back; Upper Back, Traps → upper back and neck; Forearms → elbow and wrist/hand; Abs, Obliques, Core, Lower Back → lower back | Wrist/hand if held |
| Cardio | Running, stairs: knee, lower leg, ankle/foot. Bike: knee. Row, ski: lower back, upper back | — |

- Push and Pull exercises carry `plane` (horizontal or vertical) in the catalog,
  since the first primary muscle cannot tell a row from a pull-up (both start with
  the lats). The variant rule of section 2 uses it too. [D]
- **Freeze** applies when the reported region is **primary** for the exercise. A
  **secondary** region (for example a wrist during back squats) shows a hint (grip,
  bar position) and freezes only that exercise if the report was made on it. [D]
- Unilateral exercises would freeze only the reported side; bilateral ones freeze. [D]
  Not implemented: sets are not logged per side, so a pause covers both.

## Sources

In the order they are used above.

- Kubo et al. 2010, J Strength Cond Res: https://pubmed.ncbi.nlm.nih.gov/19996769/
- Kubo et al. 2012, Eur J Appl Physiol: https://pubmed.ncbi.nlm.nih.gov/22105708/
- de Boer et al. 2007, J Physiol: https://pubmed.ncbi.nlm.nih.gov/17656438/
- Kubo et al. 2000, Eur J Appl Physiol: https://pubmed.ncbi.nlm.nih.gov/11192050/
- Kubo et al. 2004, Br J Sports Med: https://pubmed.ncbi.nlm.nih.gov/15155437/
- Reeves et al. 2005, J Appl Physiol: https://pubmed.ncbi.nlm.nih.gov/15705722/
- Couppé et al. 2012, Clin Biomech: https://pubmed.ncbi.nlm.nih.gov/22770908/
- Dideriksen et al. 2017, J Appl Physiol: https://pubmed.ncbi.nlm.nih.gov/27932679/
- Christensen et al. 2008, J Appl Physiol: https://pubmed.ncbi.nlm.nih.gov/18927270/
- Magnusson & Kjaer 2019, J Physiol: https://pmc.ncbi.nlm.nih.gov/articles/PMC6395417/
- McMaster et al. 2013, Sports Med: https://pubmed.ncbi.nlm.nih.gov/23529287/
- Bosquet et al. 2013, Scand J Med Sci Sports: https://pubmed.ncbi.nlm.nih.gov/23347054/
- Mujika & Padilla 2000, Sports Med (part I): https://pubmed.ncbi.nlm.nih.gov/10966148/
- Caterisano et al. 2019, Strength Cond J 41(3): https://doi.org/10.1519/SSC.0000000000000477 (exists; full text not read)
- McHugh 2003, Scand J Med Sci Sports: https://pubmed.ncbi.nlm.nih.gov/12641640/
- Nosaka et al. 2001, Med Sci Sports Exerc: https://pubmed.ncbi.nlm.nih.gov/11528337/
- Nosaka et al. 2005, Med Sci Sports Exerc: https://pubmed.ncbi.nlm.nih.gov/15870627/
- Lavender & Nosaka 2008, J Sci Med Sport: https://pubmed.ncbi.nlm.nih.gov/17707693/
- Chen, Nosaka & Chen 2012, Eur J Appl Physiol: https://pubmed.ncbi.nlm.nih.gov/21611825/
- Silbernagel et al. 2007, Am J Sports Med: https://pubmed.ncbi.nlm.nih.gov/17307888/
- Silbernagel, course handout 2016 (zones): https://www.mckenzieinstituteusa.org/forms/SYLLABUS_Tendinopathy%20and%20Sport%20KGS%20handout.pdf
- Silbernagel & Crossley 2015, JOSPT: https://pubmed.ncbi.nlm.nih.gov/26390272/
- Malliaras et al. 2015, JOSPT: https://pubmed.ncbi.nlm.nih.gov/26390269/
- Cook & Purdam 2009, Br J Sports Med: https://pubmed.ncbi.nlm.nih.gov/18812414/
- Cook et al. 2016, Br J Sports Med: https://pmc.ncbi.nlm.nih.gov/articles/PMC5118437/
- Magnusson, Langberg & Kjaer 2010, Nat Rev Rheumatol: https://pubmed.ncbi.nlm.nih.gov/20308995/
- Serlin et al. 1995, Pain: https://pubmed.ncbi.nlm.nih.gov/7659438/
- Boonstra et al. 2016, Front Psychol: https://pubmed.ncbi.nlm.nih.gov/27746750/
- Boyd et al. 2015, Br J Gen Pract: https://pmc.ncbi.nlm.nih.gov/articles/PMC4655731/
- NHS Lothian RefHelp, Achilles tendon problems (2024): https://apps.nhslothian.scot/refhelp/achilles-tendon-problems/
- Kubo, Kanehisa & Fukunaga 2001, J Physiol: https://pubmed.ncbi.nlm.nih.gov/11600697/
- Arampatzis et al. 2007, J Exp Biol: https://pubmed.ncbi.nlm.nih.gov/17644689/
- Arampatzis et al. 2010, J Biomech: https://pubmed.ncbi.nlm.nih.gov/20863501/
- Bohm et al. 2014, J Exp Biol: https://pubmed.ncbi.nlm.nih.gov/25267851/
- Albracht & Arampatzis 2013, Eur J Appl Physiol: https://pubmed.ncbi.nlm.nih.gov/23328797/
- Bohm, Mersmann & Arampatzis 2015, Sports Med Open: https://pmc.ncbi.nlm.nih.gov/articles/PMC4532714/
- Lazarczuk et al. 2022, Sports Med: https://pubmed.ncbi.nlm.nih.gov/35657492/
- Kongsgaard et al. 2007, Acta Physiol: https://pubmed.ncbi.nlm.nih.gov/17524067/
- Seynnes et al. 2009, J Appl Physiol: https://pubmed.ncbi.nlm.nih.gov/19478195/
- Kongsgaard et al. 2009, Scand J Med Sci Sports: https://pubmed.ncbi.nlm.nih.gov/19793213/
- Basas et al. 2023, Int J Sports Phys Ther: https://doi.org/10.26603/001c.89267
- Rio et al. 2015, Br J Sports Med: https://pubmed.ncbi.nlm.nih.gov/25979840/
- van Ark et al. 2016, J Sci Med Sport: https://pubmed.ncbi.nlm.nih.gov/26707957/
- Clifford et al. 2020, BMJ Open Sport Exerc Med: https://pubmed.ncbi.nlm.nih.gov/32818059/
- Petersen et al. 2011, Am J Sports Med: https://pubmed.ncbi.nlm.nih.gov/21825112/
- van der Horst et al. 2015, Am J Sports Med: https://pubmed.ncbi.nlm.nih.gov/25794868/
- van Dyk, Behan & Whiteley 2019, Br J Sports Med: https://pubmed.ncbi.nlm.nih.gov/30808663/
- Harøy et al. 2019, Br J Sports Med: https://pubmed.ncbi.nlm.nih.gov/29891614/
- Andersson et al. 2017, Br J Sports Med: https://pubmed.ncbi.nlm.nih.gov/27313171/
- Fredberg, Bolvig & Andersen 2008, Am J Sports Med: https://pubmed.ncbi.nlm.nih.gov/18079558/
- Peters et al. 2016, J Sci Med Sport: https://pubmed.ncbi.nlm.nih.gov/25981200/
- Miller et al. 2005, J Physiol: https://pubmed.ncbi.nlm.nih.gov/16002437/
- Langberg et al. 1999, J Physiol: https://pubmed.ncbi.nlm.nih.gov/10562353/
- Baar 2017, Sports Med: https://pubmed.ncbi.nlm.nih.gov/28332110/
- Pincivero et al. 2003, J Electromyogr Kinesiol: https://pubmed.ncbi.nlm.nih.gov/12586521/
- Pincivero & Thomas 2018, Percept Mot Skills: https://pubmed.ncbi.nlm.nih.gov/30193555/
- Pincivero 2011, Med Sci Sports Exerc: https://pubmed.ncbi.nlm.nih.gov/20508539/
- Frey Law & Avin 2010, Ergonomics: https://pmc.ncbi.nlm.nih.gov/articles/PMC2891087/
- Kuorinka et al. 1987, Appl Ergon: https://pubmed.ncbi.nlm.nih.gov/15676628/
- Mendonça et al. 2018, Korean J Pain (NMQ regions): https://pmc.ncbi.nlm.nih.gov/articles/PMC6177535/
