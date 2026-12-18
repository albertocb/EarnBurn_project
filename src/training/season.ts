import { getCalendarWeekCount, getSplitTemplate } from '../services/planningService';
import { Focus, Macrocycle, Mesocycle, SplitStrategy } from '../store/types';

/**
 * A season is a macrocycle: its blocks (mesocycles) run one after another, in
 * their order. A block starts once the one before it is done, deload included.
 * Progress comes from the day statuses alone; nothing about it is stored.
 */

/** What can follow a new block. Hypertrophy chains come first; strength is the advanced option. */
export type ChainId = 'none' | 'alternate' | 'repeat' | 'strength';

export interface Phase {
    focus: Focus;
    /** Work weeks; a deload week is added after them, as for every block. */
    weeks: number;
}

export const CHAIN_IDS: ChainId[] = ['none', 'alternate', 'repeat', 'strength'];

/**
 * Blocks added after the one being created. `alternate` gives the tendons a
 * lighter block between two heavier ones; `strength` is for those who test.
 */
export const CHAINS: Record<ChainId, Phase[]> = {
    none: [],
    alternate: [{ focus: 'HighRep', weeks: 4 }, { focus: 'Hypertrophy', weeks: 5 }],
    repeat: [{ focus: 'Hypertrophy', weeks: 5 }],
    strength: [{ focus: 'Strength', weeks: 4 }],
};

/** Stored names stay in English, like the rest of the plan. */
const BLOCK_NAMES: Record<Focus, string> = {
    Hypertrophy: 'Hypertrophy',
    HighRep: 'High-Rep',
    Strength: 'Strength',
    Peaking: 'Peaking',
};

export function blockName(focus: Focus, split: SplitStrategy): string {
    return `${BLOCK_NAMES[focus]} Block (${split})`;
}

/** The phases of a new block and what follows it, the new block first. */
export function chainPhases(first: Phase, chain: ChainId): Phase[] {
    return [first, ...CHAINS[chain]];
}

/** Calendar weeks of the phases, deloads included. */
export function phasesCalendarWeeks(phases: Phase[]): number {
    return phases.reduce((sum, phase) => sum + getCalendarWeekCount(phase.weeks), 0);
}

/**
 * The new block and the blocks that follow it. They share its split,
 * sessions, exercises, progression and effort; only the focus and the length
 * change.
 */
export function chainedBlocks(first: Mesocycle, chain: ChainId, makeId: () => string): Mesocycle[] {
    return [
        first,
        ...CHAINS[chain].map((phase) => ({
            ...first,
            id: makeId(),
            name: blockName(phase.focus, first.splitStrategy),
            focus: phase.focus,
            weeks: phase.weeks,
        })),
    ];
}

// --- Progress ---

export interface DayDone {
    mesocycleId: string;
    /** 1-based calendar week, as text. */
    week: string;
    status: 'completed' | 'partial';
}

type BlockShape = Pick<Mesocycle, 'id' | 'weeks' | 'splitStrategy' | 'sessionsPerWeek'>;

export function sessionsPerWeekOf(meso: Pick<Mesocycle, 'splitStrategy' | 'sessionsPerWeek'>): number {
    return getSplitTemplate(meso).daysPerWeek;
}

/** Days of one week of a block that are fully done. `weekNumber` is 1-based. */
export function completedDays(statuses: DayDone[], mesocycleId: string, weekNumber: number): number {
    return statuses.filter(
        (s) => s.mesocycleId === mesocycleId && s.week === String(weekNumber) && s.status === 'completed'
    ).length;
}

/** Calendar weeks of a block with every day done. */
export function weeksDone(meso: BlockShape, statuses: DayDone[]): number {
    const perWeek = sessionsPerWeekOf(meso);
    let done = 0;
    for (let week = 1; week <= getCalendarWeekCount(meso.weeks); week++) {
        if (completedDays(statuses, meso.id, week) >= perWeek) done++;
    }
    return done;
}

export function isBlockDone(meso: BlockShape, statuses: DayDone[]): boolean {
    return weeksDone(meso, statuses) >= getCalendarWeekCount(meso.weeks);
}

function hasStarted(meso: BlockShape, statuses: DayDone[]): boolean {
    return statuses.some((s) => s.mesocycleId === meso.id && s.status === 'completed');
}

/**
 * True while the block before this one is unfinished. A block already started
 * never waits, so blocks trained side by side before seasons existed stay open.
 */
export function isBlockWaiting(blocks: BlockShape[], index: number, statuses: DayDone[]): boolean {
    if (index <= 0) return false;
    return !isBlockDone(blocks[index - 1], statuses) && !hasStarted(blocks[index], statuses);
}

export type PhaseState = 'done' | 'current' | 'upcoming';

export interface SeasonPhase {
    mesocycleId: string;
    focus: Focus;
    /** Calendar weeks, deload included. */
    weeks: number;
    doneWeeks: number;
    state: PhaseState;
}

export interface SeasonProgress {
    phases: SeasonPhase[];
    /** Calendar weeks of every block, deloads included. */
    totalWeeks: number;
    /** 1-based week of the season being trained; the last week once it is all done. */
    currentWeek: number;
    /** Index of the block being trained; -1 once every block is done. */
    currentIndex: number;
}

export function seasonProgress(macro: Pick<Macrocycle, 'mesocycles'>, statuses: DayDone[]): SeasonProgress {
    const blocks = macro.mesocycles;
    const currentIndex = blocks.findIndex((meso) => !isBlockDone(meso, statuses));
    const phases = blocks.map((meso, index): SeasonPhase => ({
        mesocycleId: meso.id,
        focus: meso.focus,
        weeks: getCalendarWeekCount(meso.weeks),
        doneWeeks: weeksDone(meso, statuses),
        state: currentIndex === -1 || index < currentIndex
            ? 'done'
            : index === currentIndex ? 'current' : 'upcoming',
    }));
    const totalWeeks = phases.reduce((sum, phase) => sum + phase.weeks, 0);

    if (currentIndex === -1) return { phases, totalWeeks, currentWeek: totalWeeks, currentIndex };

    const before = phases.slice(0, currentIndex).reduce((sum, phase) => sum + phase.weeks, 0);
    const current = phases[currentIndex];
    return {
        phases,
        totalWeeks,
        currentWeek: before + Math.min(current.doneWeeks + 1, current.weeks),
        currentIndex,
    };
}
