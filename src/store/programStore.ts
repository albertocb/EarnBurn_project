import { create } from 'zustand';
import { exercises } from '../data/exercises';
import { programRepository } from '../repositories/programRepository';
import { ExerciseRef, PlanningService } from '../services/planningService';
import { ChainId, chainedBlocks } from '../training/season';
import { createId } from '../utils/id';
import { Macrocycle, Mesocycle } from './types';

const exerciseCatalog: ExerciseRef[] = exercises.map((exercise) => ({
    id: exercise.id,
    name: exercise.name,
    description: exercise.description,
    group: exercise.group,
    pattern: exercise.pattern,
    primaryMuscles: exercise.primaryMuscles,
    // Without it a hold would look like any exercise and could fill a slot of reps.
    hold: exercise.hold,
}));

interface ProgramState {
    /** False until the first load from SQLite has finished. */
    isLoaded: boolean;
    activeMacrocycleId: string | null;
    macrocycles: Macrocycle[];
    init: () => Promise<void>;
    /** These reject when the write fails; the store is already back in sync by then. */
    createMacrocycle: (name: string) => Promise<void>;
    /** Adds the block, then the blocks of the chain after it, each with its plan. */
    addMesocycle: (macrocycleId: string, meso: Mesocycle, chain?: ChainId) => Promise<void>;
    deleteMesocycle: (id: string) => Promise<void>;
    deleteMacrocycle: (id: string) => Promise<void>;
    reset: () => void;
}

export const useProgramStore = create<ProgramState>((set, get) => {
    /** Runs a write, then mirrors the database, whether the write worked or not. */
    const write = async (label: string, action: () => Promise<void>) => {
        try {
            await action();
        } catch (e) {
            console.error(`Failed to ${label}`, e);
            await get().init();
            throw e;
        }
        await get().init();
    };

    return {
        isLoaded: false,
        activeMacrocycleId: null,
        macrocycles: [],

        init: async () => {
            try {
                const loaded = await programRepository.getAllMacrocycles();
                const current = get().activeMacrocycleId;
                const stillThere = loaded.some((macro) => macro.id === current);
                set({
                    macrocycles: loaded,
                    // Keep the plan being viewed; otherwise open the newest one.
                    activeMacrocycleId: stillThere ? current : loaded[loaded.length - 1]?.id ?? null,
                    isLoaded: true,
                });
            } catch (e) {
                console.error('Failed to init program store', e);
                set({ isLoaded: true });
            }
        },

        createMacrocycle: async (name) => {
            const macro: Macrocycle = {
                id: createId('macro'),
                name: name.trim(),
                startDate: new Date().toISOString(),
                mesocycles: [],
            };

            await write('create macrocycle', () => programRepository.createMacrocycle(macro));
            set({ activeMacrocycleId: macro.id });
        },

        addMesocycle: async (macrocycleId, meso, chain = 'none') => {
            const blocks = chainedBlocks(meso, chain, () => createId('meso')).map((block) => ({
                meso: block,
                plan: PlanningService.buildPersistedPlan(block, exerciseCatalog),
            }));
            await write('add mesocycle', () => programRepository.addMesocycles(macrocycleId, blocks));
        },

        deleteMesocycle: async (id) => {
            await write('delete mesocycle', () => programRepository.deleteMesocycle(id));
        },

        deleteMacrocycle: async (id) => {
            await write('delete macrocycle', () => programRepository.deleteMacrocycle(id));
        },

        reset: () => {
            set({ activeMacrocycleId: null, macrocycles: [] });
        },
    };
});
