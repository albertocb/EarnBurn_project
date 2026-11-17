export interface AthleteStats {
    name: string;
    age: number;
    height: number; // in cm
    weight: number; // in kg
    bodyFat: number; // percentage
    units: 'metric' | 'imperial';
}

export interface MetricEntry {
    date: string; // ISO date
    weight: number;
    bodyFat: number;
}

export type Focus = 'Hypertrophy' | 'Strength' | 'Peaking';

export type SplitStrategy = 'Full Body' | 'Upper/Lower' | 'PPL';
export type ProgressionModel = 'Linear' | 'Double Progression' | 'RPE Stop';
export type VolumePreset = 'Hypertrophy' | 'Strength';

export interface Mesocycle {
    id: string;
    name: string;
    /** Work weeks only. Calendar always adds one mandatory deload week. */
    weeks: number;
    focus: Focus;
    progressionModel: ProgressionModel;
    splitId?: string;
    splitStrategy: SplitStrategy;
    sessionsPerWeek: number;
    volumePreset: VolumePreset;
    /** Add sets through the block instead of repeating week 1. */
    volumeRamp: boolean;
    /** Reps in reserve in the last work week; earlier weeks start easier. */
    targetRir: number;
    exercises?: string[];
}

export interface Macrocycle {
    id: string;
    name: string;
    startDate: string;
    mesocycles: Mesocycle[];
}
