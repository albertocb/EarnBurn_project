import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * How much of the bottom of the window the keyboard covers; 0 while it is
 * closed. The app draws edge to edge, so Android does not shrink the window
 * for it. (`KeyboardAvoidingView` gets this wrong under a native header, and
 * keeps a gap once the keyboard closes.)
 */
export function useKeyboardHeight(): number {
    const insets = useSafeAreaInsets();
    const [height, setHeight] = useState(0);

    useEffect(() => {
        const shown = Keyboard.addListener('keyboardDidShow', (event) => setHeight(event.endCoordinates.height));
        const hidden = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
        return () => {
            shown.remove();
            hidden.remove();
        };
    }, []);

    if (height === 0) return 0;
    // Android leaves the navigation bar out of the keyboard's height.
    return Platform.OS === 'android' ? height + insets.bottom : height;
}
