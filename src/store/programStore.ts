import { create } from 'zustand';
import { exercises } from '../data/exercises';
import { programRepository } from '../repositories/programRepository';
import { ExerciseRef, PlanningService } from '../services/planningService';
import { createId } from '../utils/id';
import { Macrocycle, Mesocycle } from './types';

const exerciseCatalog: ExerciseRef[] = exercises.map((exercise) => ({
    id: exercise.id,
    name: exercise.name,
    description: exercise.description,
    group: exercise.group,
    pattern: exercise.pattern,
}));

interface ProgramState {
    activeMacrocycleId: string | null;
    macrocycles: Macrocycle[];
    init: () => Promise<void>;
    createMacrocycle: (name: string) => Promise<void>;
    addMesocycle: (macrocycleId: string, meso: Mesocycle) => Promise<void>;
    deleteMacrocycle: (id: string) => Promise<void>;
    reset: () => void;
}

export const useProgramStore = create<ProgramState>((set, get) => ({
    activeMacrocycleId: null,
    macrocycles: [],

    init: async () => {
        try {
            const loaded = await programRepository.getAllMacrocycles();
            const activeId = loaded.length > 0 ? loaded[0].id : null;
            set({ macrocycles: loaded, activeMacrocycleId: activeId });
        } catch (e) {
            console.error('Failed to init program store', e);
        }
    },

    createMacrocycle: async (name) => {
        const previous = get();
        const newMacro: Macrocycle = {
            id: createId('macro'),
            name,
            startDate: new Date().toISOString(),
            mesocycles: [],
        };

        set({
            macrocycles: [...previous.macrocycles, newMacro],
            activeMacrocycleId: newMacro.id,
        });

        try {
            await programRepository.createMacrocycle(newMacro);
        } catch (e) {
            console.error('Failed to create macrocycle', e);
            await get().init();
        }
    },

    addMesocycle: async (macrocycleId, meso) => {
        const state = get();
        const macro = state.macrocycles.find((m) => m.id === macrocycleId);
        if (!macro) return;

        const order = macro.mesocycles.length;
        const plan = PlanningService.buildPersistedPlan(meso, exerciseCatalog);

        set({
            macrocycles: state.macrocycles.map((m) =>
                m.id === macrocycleId
                    ? { ...m, mesocycles: [...m.mesocycles, meso] }
                    : m
            ),
        });

        try {
            await programRepository.addMesocycle(macrocycleId, meso, order, plan);
        } catch (e) {
            console.error('Failed to add mesocycle', e);
            await get().init();
        }
    },

    deleteMacrocycle: async (id) => {
        const previous = get();
        set({
            macrocycles: previous.macrocycles.filter((m) => m.id !== id),
            activeMacrocycleId: previous.activeMacrocycleId === id ? null : previous.activeMacrocycleId,
        });
        try {
            await programRepository.deleteMacrocycle(id);
        } catch (e) {
            console.error('Failed to delete macrocycle', e);
            await get().init();
        }
    },

    reset: () => {
        set({ activeMacrocycleId: null, macrocycles: [] });
    }
}));
