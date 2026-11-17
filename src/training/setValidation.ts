export function isValidLoggedSet(weight: number, reps: number): boolean {
    return Number.isFinite(weight) && weight >= 0 && Number.isFinite(reps) && reps >= 0 && Number.isInteger(reps);
}
