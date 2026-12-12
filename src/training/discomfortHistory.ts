/*
 * The discomfort history, as the athlete reads it later: every report grouped
 * by the session it was made in, and a summary of each zone (how often, when,
 * how bad). Rules that act on it live in discomfortRules.ts.
 */
import {
    DISCOMFORT_INTENSITIES,
    DiscomfortIntensity,
    DiscomfortKind,
    DiscomfortZone,
    SavedDiscomfortReport,
    zoneKey,
} from './discomfort';

/** One zone (region and side) across the whole history. */
export interface ZoneSummary {
    /** `zoneKey` of the zone: the filter's value. */
    key: string;
    zone: DiscomfortZone;
    count: number;
    /** ISO timestamps of its oldest and newest sessions. */
    firstDate: string;
    lastDate: string;
    /** The worst intensity reported during an exercise; null when only mornings or spots were reported. */
    worst: DiscomfortIntensity | null;
    /** Whether it was reported within the window given to `summarizeZones`. */
    recent: boolean;
}

/** The reports of one session. */
export interface SessionGroup {
    sessionId: string;
    /** ISO timestamp of the session. */
    date: string;
    reports: SavedDiscomfortReport[];
}

/** Within a session: first what was asked before training, then what came up during it. */
const KIND_ORDER: Record<DiscomfortKind, number> = { morning: 0, spot: 1, exercise: 2 };

const byDateDesc = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);

/** The worst of some intensities, or null when none was given. */
export function worstIntensity(intensities: (DiscomfortIntensity | undefined)[]): DiscomfortIntensity | null {
    let worst = -1;
    for (const intensity of intensities) {
        if (intensity) worst = Math.max(worst, DISCOMFORT_INTENSITIES.indexOf(intensity));
    }
    return worst < 0 ? null : DISCOMFORT_INTENSITIES[worst];
}

/**
 * Each zone reported, most recently reported first. A zone is recent when its
 * last report is no older than `recentDays` before `now`.
 */
export function summarizeZones(reports: SavedDiscomfortReport[], now: Date, recentDays: number): ZoneSummary[] {
    const since = now.getTime() - recentDays * 24 * 60 * 60 * 1000;
    const zones = new Map<string, SavedDiscomfortReport[]>();
    for (const report of reports) {
        const key = zoneKey(report);
        const found = zones.get(key);
        if (found) found.push(report);
        else zones.set(key, [report]);
    }

    return [...zones.entries()]
        .map(([key, found]) => {
            const dates = found.map((report) => report.date).sort();
            const lastDate = dates[dates.length - 1];
            return {
                key,
                zone: { region: found[0].region, side: found[0].side },
                count: found.length,
                firstDate: dates[0],
                lastDate,
                worst: worstIntensity(found.map((report) => report.intensity)),
                recent: new Date(lastDate).getTime() >= since,
            };
        })
        .sort((a, b) => byDateDesc(a.lastDate, b.lastDate) || a.key.localeCompare(b.key));
}

/** The reports of one zone, or all of them when `key` is null. */
export function filterByZone(reports: SavedDiscomfortReport[], key: string | null): SavedDiscomfortReport[] {
    return key === null ? reports : reports.filter((report) => zoneKey(report) === key);
}

/** Reports grouped by session, newest session first. */
export function groupBySession(reports: SavedDiscomfortReport[]): SessionGroup[] {
    const sessions = new Map<string, SessionGroup>();
    for (const report of reports) {
        const found = sessions.get(report.sessionId);
        if (found) found.reports.push(report);
        else sessions.set(report.sessionId, { sessionId: report.sessionId, date: report.date, reports: [report] });
    }

    return [...sessions.values()]
        .map((group) => ({
            ...group,
            // A stable sort keeps the saved order between reports of the same kind.
            reports: [...group.reports].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]),
        }))
        .sort((a, b) => byDateDesc(a.date, b.date));
}
