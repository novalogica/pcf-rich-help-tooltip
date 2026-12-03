import { useEffect, useState } from "react";

/**
 * The result of an async lookup for `key`, e.g. a column's type or a record's
 * currency symbol. While the lookup for the current key runs, `resolved` is
 * false and `value` null: the answer for a previous key (another record or
 * column) is never handed out for this one, and a late answer for an old key
 * is dropped. A failed lookup resolves to null. A null key means there is
 * nothing to look up.
 *
 * `load` is only called when the key changes, so the key must name everything
 * the lookup depends on.
 */
export const useLookup = <T>(
    key: string | null,
    load: () => Promise<T | null>,
): { value: T | null; resolved: boolean } => {
    const [result, setResult] = useState<{ key: string; value: T | null } | null>(null);

    useEffect(() => {
        if (key === null) {
            return undefined;
        }
        let cancelled = false;
        const run = async (): Promise<void> => {
            let value: T | null = null;
            try {
                value = await load();
            } catch {
                value = null;
            }
            if (!cancelled) {
                setResult({ key, value });
            }
        };
        void run();
        return () => {
            cancelled = true;
        };
        // Keyed on `key` alone, by contract (see above): `load` is a new
        // function every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    if (key === null) {
        return { value: null, resolved: true };
    }
    return result !== null && result.key === key
        ? { value: result.value, resolved: true }
        : { value: null, resolved: false };
};
