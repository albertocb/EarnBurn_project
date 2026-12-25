import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_SESSION_MS } from '../training/sessionCheck';
import { persistStorage } from './storage';

interface SessionCheckState {
    /** How long a session usually takes; kept here so it is known without reading the database. */
    usualMs: number;
    /** The system prompt for notifications was already shown for this: it is not insisted on. */
    askedPermission: boolean;
}

export const useSessionCheckStore = create<SessionCheckState>()(
    persist((): SessionCheckState => ({ usualMs: DEFAULT_SESSION_MS, askedPermission: false }), {
        name: 'earnburn.sessionCheck',
        storage: persistStorage,
    })
);
