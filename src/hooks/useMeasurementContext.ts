import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { TrainingLogEntry, workoutRepository } from '../repositories/workoutRepository';
import { currentBlockStart } from '../training/measurements';
import { toLocalDayKey } from '../utils/date';

const EVER = new Date(0).toISOString();

/** What was trained, to read the measurements against. Null while it loads. */
export function useMeasurementContext(): { log: TrainingLogEntry[]; blockStart: string | null } | null {
    const [context, setContext] = useState<{ log: TrainingLogEntry[]; blockStart: string | null } | null>(null);

    useFocusEffect(
        useCallback(() => {
            let cancelled = false;
            Promise.all([workoutRepository.getTrainingLog(), workoutRepository.getSessionsSince(EVER)])
                .then(([log, sessions]) => {
                    if (cancelled) return;
                    setContext({ log, blockStart: currentBlockStart(sessions, (iso) => toLocalDayKey(new Date(iso))) });
                })
                .catch((e) => {
                    console.error('Failed to load the training behind the measurements', e);
                    // The measurements are worth showing without it.
                    if (!cancelled) setContext({ log: [], blockStart: null });
                });
            return () => {
                cancelled = true;
            };
        }, [])
    );

    return context;
}
