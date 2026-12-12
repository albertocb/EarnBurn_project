import { create } from 'zustand';
import { exercises } from '../data/exercises';
import {
    getRecommendationAutoKey,
    getRecommendedExerciseIds,
} from '../training/recommendedExercises';

type SelectionOrigin = 'auto' | 'manual';

const HOLD_IDS = new Set(exercises.filter((exercise) => exercise.hold).map((exercise) => exercise.id));

interface RecommendationParams {
    splitStrategy: string;
    focus?: string;
    sessionsPerWeek?: number;
}

interface SelectionState {
    selectedExerciseIds: string[];
    selectionOrigin: SelectionOrigin;
    autoKey: string | null;
    hasManualEdits: boolean;
    toggleExercise: (id: string) => void;
    setSelectedExercises: (ids: string[], origin?: SelectionOrigin, autoKey?: string | null) => void;
    markSelectionManual: () => void;
    applyRecommendedDefaults: (params: RecommendationParams) => void;
    /**
     * Adds or removes holds. They are a choice of their own: this keeps the
     * selection recommended or manual as it was, and the recommendation keeps them.
     */
    setHolds: (ids: string[], on: boolean) => void;
    clearSelection: () => void;
    resetSelectionState: () => void;
}

export const useSelectionStore = create<SelectionState>((set) => ({
    selectedExerciseIds: [],
    selectionOrigin: 'manual',
    autoKey: null,
    hasManualEdits: false,
    toggleExercise: (id) =>
        set((state) => {
            const isSelected = state.selectedExerciseIds.includes(id);
            return {
                selectedExerciseIds: isSelected
                    ? state.selectedExerciseIds.filter((exId) => exId !== id)
                    : [...state.selectedExerciseIds, id],
                selectionOrigin: 'manual',
                autoKey: null,
                hasManualEdits: true,
            };
        }),
    setSelectedExercises: (ids, origin = 'manual', autoKey = null) =>
        set({
            selectedExerciseIds: ids,
            selectionOrigin: origin,
            autoKey: origin === 'auto' ? autoKey : null,
            hasManualEdits: origin === 'manual',
        }),
    markSelectionManual: () => set({ selectionOrigin: 'manual', autoKey: null, hasManualEdits: true }),
    applyRecommendedDefaults: (params) => {
        const key = getRecommendationAutoKey(params);
        set((state) => ({
            selectedExerciseIds: [
                ...getRecommendedExerciseIds(params),
                ...state.selectedExerciseIds.filter((id) => HOLD_IDS.has(id)),
            ],
            selectionOrigin: 'auto',
            autoKey: key,
            hasManualEdits: false,
        }));
    },
    setHolds: (ids, on) =>
        set((state) => {
            const rest = state.selectedExerciseIds.filter((id) => !ids.includes(id));
            return { selectedExerciseIds: on ? [...rest, ...ids] : rest };
        }),
    clearSelection: () =>
        set({
            selectedExerciseIds: [],
            selectionOrigin: 'manual',
            autoKey: null,
            hasManualEdits: true,
        }),
    resetSelectionState: () =>
        set({ selectedExerciseIds: [], selectionOrigin: 'manual', autoKey: null, hasManualEdits: false }),
}));
