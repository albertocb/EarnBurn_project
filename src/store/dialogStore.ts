import { create } from 'zustand';

/** What the dialog is about, which decides its colour and icon. */
export type DialogTone = 'info' | 'warning' | 'danger';

export interface DialogButton {
    text: string;
    onPress?: () => void;
    /** 'cancel' backs out and sits last; 'destructive' deletes or discards something. */
    style?: 'default' | 'cancel' | 'destructive';
    /** Gives the filled look to this button, when the safe answer should stand out. */
    primary?: boolean;
}

export interface DialogOptions {
    /** Left out: 'danger' when a button is destructive, otherwise 'info'. */
    tone?: DialogTone;
    /** The Android back button and a tap outside close it. Off by default. */
    cancelable?: boolean;
    /** Runs when it was closed that way. */
    onDismiss?: () => void;
}

export interface DialogRequest extends DialogOptions {
    id: number;
    title: string;
    message?: string;
    buttons: DialogButton[];
}

interface DialogState {
    /** The first one is on screen; the rest wait for it to be answered. */
    queue: DialogRequest[];
    close: (id: number) => void;
}

export const useDialogStore = create<DialogState>((set) => ({
    queue: [],
    close: (id) => set((state) => ({ queue: state.queue.filter((dialog) => dialog.id !== id) })),
}));

let nextId = 0;

/** What the user would see: two dialogs that read the same are the same one. */
const signature = (dialog: DialogRequest) =>
    JSON.stringify([dialog.title, dialog.message, dialog.buttons.map((button) => button.text)]);

/**
 * Shows a dialog in the app's own style (drawn by DialogHost). It takes the same
 * arguments as React Native's Alert.alert, which it replaces.
 */
export function showDialog(title: string, message?: string, buttons?: DialogButton[], options: DialogOptions = {}) {
    nextId += 1;
    const request: DialogRequest = { ...options, id: nextId, title, message, buttons: buttons ?? [] };
    // A quick double tap asks for the same dialog twice before it is on screen.
    useDialogStore.setState((state) => (
        state.queue.some((other) => signature(other) === signature(request)) ? state : { queue: [...state.queue, request] }
    ));
}
