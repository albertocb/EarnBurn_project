/*
 * Discomfort in a tendon or joint, as the athlete reports it: where (a region
 * of the body, its side and optionally a spot), how much, and when. The app
 * only records and asks; it does not diagnose. Rules and sources:
 * docs/tendon-load.md, sections 3, 4 and 8.
 */

/** The 9 regions of the Nordic Musculoskeletal Questionnaire, plus chest and lower leg. */
export const BODY_REGIONS = [
    'neck',
    'shoulder',
    'chest',
    'upperBack',
    'elbow',
    'wristHand',
    'lowerBack',
    'hipThigh',
    'knee',
    'lowerLeg',
    'ankleFoot',
    'other',
] as const;
export type BodyRegion = (typeof BODY_REGIONS)[number];

export type BodySide = 'left' | 'right';

const PAIRED_REGIONS = new Set<BodyRegion>(['shoulder', 'chest', 'elbow', 'wristHand', 'hipThigh', 'knee', 'lowerLeg', 'ankleFoot']);

/** Whether a region has a left and a right. */
export function isPairedRegion(region: BodyRegion): boolean {
    return PAIRED_REGIONS.has(region);
}

/** Optional spots inside each region, mostly where a tendon is. */
export const REGION_SPOTS: Record<BodyRegion, readonly string[]> = {
    neck: [],
    shoulder: ['front', 'top', 'back'],
    chest: ['armpit'],
    upperBack: [],
    elbow: ['outside', 'inside', 'front', 'back'],
    wristHand: ['wrist', 'fingers'],
    lowerBack: [],
    hipThigh: ['groin', 'hipFront', 'hipSide', 'sitBone', 'thighFront', 'thighBack'],
    knee: ['aboveKneecap', 'belowKneecap', 'inside', 'outside', 'back'],
    lowerLeg: ['shin', 'calf'],
    ankleFoot: ['achilles', 'heel', 'ankleFront'],
    other: [],
};

/** Mild 1–3, moderate 4–5, severe 6–10 out of 10. */
export const DISCOMFORT_INTENSITIES = ['mild', 'moderate', 'severe'] as const;
export type DiscomfortIntensity = (typeof DISCOMFORT_INTENSITIES)[number];

/** The scores of each intensity, out of 10. */
export const INTENSITY_SCORES: Record<DiscomfortIntensity, { min: number; max: number }> = {
    mild: { min: 1, max: 3 },
    moderate: { min: 4, max: 5 },
    severe: { min: 6, max: 10 },
};

/** The scores offered when reporting: 0 would be no discomfort, so they start at 1. */
export const DISCOMFORT_SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

/** The intensity a score out of 10 falls in; the rules read the intensity. */
export function intensityFromScore(score: number): DiscomfortIntensity {
    return score >= INTENSITY_SCORES.severe.min ? 'severe' : score >= INTENSITY_SCORES.moderate.min ? 'moderate' : 'mild';
}

/** "6/10", or the range of the intensity for reports made before scores ("4–5/10"); null when neither. */
export function formatScore(report: { score?: number; intensity?: DiscomfortIntensity }): string | null {
    if (report.score !== undefined) return `${report.score}/10`;
    if (!report.intensity) return null;
    const { min, max } = INTENSITY_SCORES[report.intensity];
    return `${min}–${max}/10`;
}

/**
 * What a report answers: discomfort during an exercise, stiffness or pain that
 * morning, or pain in one exact spot (not like muscle soreness).
 */
export const DISCOMFORT_KINDS = ['exercise', 'morning', 'spot'] as const;
export type DiscomfortKind = (typeof DISCOMFORT_KINDS)[number];

/** Morning stiffness or pain compared with the week before. */
export const DISCOMFORT_TRENDS = ['better', 'same', 'worse'] as const;
export type DiscomfortTrend = (typeof DISCOMFORT_TRENDS)[number];

/** How a report from an earlier session was the next morning. */
export const NEXT_MORNING_ANSWERS = ['fine', 'same', 'worse'] as const;
export type NextMorning = (typeof NEXT_MORNING_ANSWERS)[number];

export interface DiscomfortZone {
    region: BodyRegion;
    side?: BodySide;
    spot?: string;
}

export interface DiscomfortReport extends DiscomfortZone {
    id: string;
    kind: DiscomfortKind;
    /** The exercise it was felt in, for `exercise` reports. */
    exerciseName?: string;
    intensity?: DiscomfortIntensity;
    /**
     * How much, from 1 to 10, for `exercise` reports; `intensity` is its band.
     * Reports made before scores existed only have the intensity.
     */
    score?: number;
    /** Whether it eased as the athlete warmed up; unanswered when undefined. */
    easedWithWarmup?: boolean;
    /** For `morning` reports. */
    trend?: DiscomfortTrend;
    note?: string;
}

/** A saved report, with the date of its session and the answer given about it later, if any. */
export interface SavedDiscomfortReport extends DiscomfortReport {
    sessionId: string;
    /** ISO timestamp of the session. */
    date: string;
    nextMorning?: NextMorning;
}

/** How long a report keeps the check-in at the start of a session. */
export const CHECK_IN_DAYS = 14;

/** A region and side, as one key: reports of the same zone are asked about together. */
export const zoneKey = (zone: DiscomfortZone) => (zone.side ? `${zone.region}:${zone.side}` : zone.region);

/** One question about the next morning, for every report of one zone in the last session that had any. */
export interface FollowUp {
    zone: DiscomfortZone;
    reportIds: string[];
}

/**
 * What to ask about at the start of a session, from the reports of the last
 * CHECK_IN_DAYS days (any order): nothing when there are none; otherwise
 * whether each zone that bothered during an exercise in the latest session
 * with such reports was fine the next morning, unless already answered.
 */
export function getCheckIn(reports: SavedDiscomfortReport[], now: Date): { show: boolean; followUps: FollowUp[] } {
    const since = now.getTime() - CHECK_IN_DAYS * 24 * 60 * 60 * 1000;
    const recent = reports.filter((report) => new Date(report.date).getTime() >= since);
    if (recent.length === 0) return { show: false, followUps: [] };

    const duringExercise = recent.filter((report) => report.kind === 'exercise');
    const latest = duringExercise.reduce<SavedDiscomfortReport | null>(
        (newest, report) => (!newest || report.date > newest.date ? report : newest),
        null
    );
    const followUps = new Map<string, FollowUp>();
    for (const report of duringExercise) {
        if (report.sessionId !== latest?.sessionId || report.nextMorning) continue;
        const key = zoneKey(report);
        const entry = followUps.get(key);
        if (entry) entry.reportIds.push(report.id);
        else followUps.set(key, { zone: { region: report.region, side: report.side }, reportIds: [report.id] });
    }
    return { show: true, followUps: [...followUps.values()] };
}
