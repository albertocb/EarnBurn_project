import { workoutRepository } from '../repositories/workoutRepository';
import { useSessionCheckStore } from '../store/sessionCheckStore';
import { usualSessionMs } from '../training/sessionCheck';
import { DURATION_LOOKBACK_DAYS } from '../training/trainingDays';

/**
 * Learns how long a session usually takes from the ones saved lately. Kept
 * apart from sessionCheckService, which also runs without a screen and must
 * not open the database: the app may be opening it at that very moment.
 */
export async function refreshUsualSession() {
    try {
        const since = new Date(Date.now() - DURATION_LOOKBACK_DAYS * 24 * 60 * 60 * 1000).toISOString();
        useSessionCheckStore.setState({ usualMs: usualSessionMs(await workoutRepository.getSessionsSince(since)) });
    } catch (e) {
        console.error('Failed to work out the usual session length', e);
    }
}
