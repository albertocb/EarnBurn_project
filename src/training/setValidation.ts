/**
 * Whether a set can be logged as done. Weight may be zero (bodyweight work),
 * but a set needs at least one whole rep: an empty row ticked by accident
 * would otherwise count as training and mark its exercise as completed.
 */
export function isValidLoggedSet(weight: number, reps: number): boolean {
    return Number.isFinite(weight) && weight >= 0 && Number.isInteger(reps) && reps >= 1;
}
