import { useEffect } from 'react';
import { AppState, Keyboard } from 'react-native';

/**
 * Lets go of the text field when the app is left. Closing the keyboard with
 * the back gesture keeps the field focused, and Android would open the
 * keyboard on it again, unasked, when the app comes back. What was typed stays.
 */
export function useBlurOnBackground() {
    useEffect(() => {
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'background') Keyboard.dismiss();
        });
        return () => subscription.remove();
    }, []);
}
