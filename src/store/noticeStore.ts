import { create } from 'zustand';

export interface Notice {
    id: number;
    title: string;
    message?: string;
}

/** Only the latest one is shown: it is news, not a question waiting for an answer. */
export const useNoticeStore = create<{ notice: Notice | null }>(() => ({ notice: null }));

let nextId = 0;

/**
 * Tells the user something in a brief bar at the bottom (drawn by NoticeHost).
 * For anything that needs a decision, or that went wrong, use showDialog.
 */
export function showNotice(title: string, message?: string) {
    nextId += 1;
    useNoticeStore.setState({ notice: { id: nextId, title, message } });
}

export function closeNotice(id: number) {
    useNoticeStore.setState((state) => (state.notice?.id === id ? { notice: null } : state));
}
