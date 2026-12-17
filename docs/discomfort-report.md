# Discomfort report for a physiotherapist

From Profile → Discomfort → "Export for the physio", the history becomes a PDF
of one or two A4 pages, made on the phone (`expo-print`) and shared with the
system sheet (`expo-sharing`). Nothing is uploaded. The period (4, 8 or 12
weeks, or everything; 8 by default, the window the rules read) and the
language (English or Spanish, whatever the app's) are picked when exporting.

**Page 1, the summary.** A physiotherapist should get the picture from it alone.
- Header: athlete's name (unless it is still the default), period, and that it
  is the athlete's own record, not a diagnosis.
- Zones the app suggested seeing a physiotherapist about, if any.
- One row per current zone (reported in the last 14 days, or with a load
  change still in force): spot, first and last date, sessions, worst and
  latest score, trend, eased with the warm-up, next morning, exercises.
- One chart per current zone: the worst score of each week as bars, and the
  heaviest set of the exercise it was felt in most as a line.
- Zones with nothing recent, one line each.

**Page 2, the detail.** The load changes the app made (replayed from
`discomfortRules.ts`), then each report on the current zones, oldest first,
with what was lifted that day. Past 30 reports the oldest are left out, never
the summary.

**Scores.** Since migration 0011 a report during an exercise stores a score
from 1 to 10 (`score`); `intensity` is its band (mild 1–3, moderate 4–5,
severe 6–10) and is what the rules read. Older reports only have the band, and
the report shows its range.

Content: `src/training/discomfortReport.ts`. Layout: `src/services/discomfortReportHtml.ts`.
