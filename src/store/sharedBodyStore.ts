import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { BodyField, PendingBody } from '../training/sharedBody';
import { persistStorage } from './storage';

interface SharedBodyState {
    /** Typed here and not written to Health Connect yet. Kept, so nothing is lost if the app closes first. */
    pending: PendingBody;
    addPending: (values: PendingBody) => void;
    /** Drops a value once written, unless a newer one was typed meanwhile. */
    clearWritten: (written: PendingBody) => void;
    /** Drops everything: sharing was turned off or the data was reset. */
    clearPending: () => void;
    /** Sharing is on but Health Connect no longer lets the app read. Not saved: checked on every sync. */
    needsPermission: boolean;
    setNeedsPermission: (needsPermission: boolean) => void;
}

export const useSharedBodyStore = create<SharedBodyState>()(
    persist(
        (set) => ({
            pending: {},
            addPending: (values) => set((state) => ({ pending: { ...state.pending, ...values } })),
            clearWritten: (written) =>
                set((state) => {
                    const pending = { ...state.pending };
                    for (const field of Object.keys(written) as BodyField[]) {
                        if (pending[field] === written[field]) delete pending[field];
                    }
                    return { pending };
                }),
            clearPending: () => set({ pending: {} }),
            needsPermission: false,
            setNeedsPermission: (needsPermission) => set({ needsPermission }),
        }),
        {
            name: 'earnburn.sharedBody',
            storage: persistStorage,
            partialize: ({ pending }) => ({ pending }),
        }
    )
);
