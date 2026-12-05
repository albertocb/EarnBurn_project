/**
 * Parsers for numbers typed on a phone keypad. Many locales (Spanish among
 * them) put a comma on the decimal pad, which `Number()` reads as NaN.
 */

/** A non-negative decimal such as `72.5` or `72,5`; null when it is not one. */
export function parseDecimal(text: string): number | null {
    const normalized = text.trim().replace(',', '.');
    if (!/^(\d+\.?\d*|\.\d+)$/.test(normalized)) return null;
    const value = Number(normalized);
    return Number.isFinite(value) ? value : null;
}

/** A non-negative whole number; null for anything else, decimals included. */
export function parseWholeNumber(text: string): number | null {
    const trimmed = text.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    return Number(trimmed);
}

/** `72.5` → "72.5", `70` → "70": at most one decimal, none when it would be zero. */
export function formatDecimal(value: number): string {
    return String(Math.round(value * 10) / 10);
}
