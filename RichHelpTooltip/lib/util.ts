/** Trimmed text, or null when there is none (not a string, or only spaces). */
export const text = (value: unknown): string | null =>
    typeof value === "string" && value.trim() !== "" ? value.trim() : null;

/** Class names joined, leaving out the ones switched off. */
export const cx = (...names: (string | false)[]): string => names.filter(Boolean).join(" ");

/** A whole number within [min, max]; the fallback when missing or not positive. */
export const clampInt = (value: number | null | undefined, min: number, max: number, fallback: number): number => {
    if (value === null || value === undefined || isNaN(value) || value <= 0) {
        return fallback;
    }
    return Math.min(max, Math.max(min, Math.round(value)));
};

/** A localized template with its placeholders filled: "Help: {0}" → "Help: Name". */
export const fill = (template: string, ...values: string[]): string =>
    template.replace(/\{(\d+)\}/g, (match, index: string) => values[Number(index)] ?? match);

/** How long a lookup the editor waits on may take: metadata and currency requests. */
const DEADLINE_MS = 5000;

/**
 * The step's answer, or a failure after `DEADLINE_MS` without one: a host or a
 * request that never answers cannot hold a typed value back forever, and a
 * cache that keeps only answers asks again next time.
 */
export const inTime = <T>(step: Promise<T>): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expired = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), DEADLINE_MS);
    });
    return Promise.race([step, expired]).finally(() => clearTimeout(timer));
};
