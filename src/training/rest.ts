const COMPOUND_PATTERNS = ['Push', 'Pull', 'Squat', 'Hinge', 'Lunge', 'Carry'];

export interface RepRange {
    min: number;
    max: number;
}

/** Reads "8-12" or "5"; null when the text is not a rep target. */
export function parseRepRange(targetReps: string): RepRange | null {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(targetReps.trim());
    if (!match) return null;
    const min = Number(match[1]);
    const max = match[2] === undefined ? min : Number(match[2]);
    return max >= min ? { min, max } : null;
}

/**
 * Suggested rest after a set: heavy compound work needs the longest break,
 * isolation work the shortest.
 */
export function getRestSeconds(pattern: string | undefined, targetReps: string): number {
    const isCompound = pattern !== undefined && COMPOUND_PATTERNS.includes(pattern);
    if (!isCompound) return 75;

    const range = parseRepRange(targetReps);
    return range !== null && range.max <= 6 ? 180 : 120;
}
