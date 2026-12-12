import { useEffect, useState } from 'react';

/**
 * The current time, refreshed every `intervalMs` while `active`. Anything a
 * screen shows that depends on the time must be worked out from this value:
 * the React Compiler keeps the result of a call like `Date.now()` made during
 * render, so the screen would never change.
 */
export function useNow(active: boolean, intervalMs = 500): number {
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        setNow(Date.now());
        if (!active) return;
        const interval = setInterval(() => setNow(Date.now()), intervalMs);
        return () => clearInterval(interval);
    }, [active, intervalMs]);

    return now;
}
