export interface AthleteStats {
    name: string;
    age: number;
    height: number; // in cm
    weight: number; // in kg
    bodyFat: number; // percentage
    units: 'metric' | 'imperial';
    /** Only used to estimate the energy spent at rest. Null until the athlete says. */
    sex: 'male' | 'female' | null;
}

export interface MetricEntry {
    date: string; // ISO date
    weight: number;
    /** 0 when it is not known: a weight from another app, before any body fat was logged. */
    bodyFat: number;
}

/**
 * What the block trains for; it sets the reps and sets of the plan. HighRep is
 * hypertrophy at 15-30 reps, easier on tendons and joints. Peaking is no longer
 * offered: older blocks may still carry it, and plan like Strength.
 */
export type Focus = 'Hypertrophy' | 'HighRep' | 'Strength' | 'Peaking';

export type SplitStrategy = 'Full Body' | 'Upper/Lower' | 'PPL';
export type ProgressionModel = 'Linear' | 'Double Progression' | 'RPE Stop';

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
