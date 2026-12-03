import { MutableRefObject, RefObject, useEffect, useRef, useState } from "react";
import { FieldConfig } from "../lib/config";
import { isSaveKey } from "../lib/keys";

export interface SharedFieldProps {
    readOnly: boolean;
    placeholder: string;
    appearance: "filled-darker";
    required: boolean;
    "aria-required": true | undefined;
    "aria-label": string | undefined;
    onFocus: () => void;
    onBlur: () => void;
}

/**
 * Hands a changed value to the form, once. The bound value only catches up on
 * the next updateView, so Enter followed by blur would otherwise send the same
 * value twice and fire the column's OnChange twice.
 *
 * A value an OnChange rejected is not sent again if typed again while the
 * bound value has not moved, as in the native field: no second OnChange, and
 * the field shows the kept value on leaving.
 */
export const useCommitOnce = <T>(current: T, onCommit: (value: T) => void): ((value: T) => void) => {
    const sent = useRef<{ from: T; value: T } | null>(null);
    // Once the bound value moves, that send is settled: forget it, or putting
    // the old value back (A → B → A) would block typing B again.
    useEffect(() => {
        sent.current = null;
    }, [current]);
    return (value: T) => {
        const last = sent.current;
        if (value === current || (last !== null && last.from === current && last.value === value)) {
            return;
        }
        sent.current = { from: current, value };
        onCommit(value);
    };
};

/**
 * What the text and number editors share. `readOnly` rather than `disabled`
 * keeps the native grey box and lets the value be copied. The form's label is
 * not tied to the input, so the accessible name is set here. Focus switches the
 * placeholder ("---" / the native hint); blur commits, and both refresh from
 * the host (see useDraft).
 */
export const useFieldProps = (
    field: FieldConfig,
    commit: () => void,
    refresh: () => void,
): { focused: MutableRefObject<boolean>; props: SharedFieldProps } => {
    const focused = useRef(false);
    const [hasFocus, setHasFocus] = useState(false);

    return {
        focused,
        props: {
            readOnly: field.readOnly,
            placeholder: hasFocus && !field.readOnly && field.focusPlaceholder !== null
                ? field.focusPlaceholder
                : field.placeholder,
            appearance: "filled-darker",
            required: field.required,
            "aria-required": field.required || undefined,
            "aria-label": field.label || undefined,
            onFocus: () => {
                focused.current = true;
                setHasFocus(true);
                refresh();
            },
            onBlur: () => {
                focused.current = false;
                setHasFocus(false);
                commit();
                refresh();
            },
        },
    };
};

/**
 * Ctrl+S while still in the field: the native field writes what is typed
 * before the form saves. Listened to on the element itself, so it runs before
 * the form's own shortcut handlers higher up. `rebind` names what swaps the
 * element (e.g. input for textarea).
 */
export const useSaveKey = (element: RefObject<HTMLElement>, commit: () => void, rebind?: unknown): void => {
    const latest = useRef(commit);
    latest.current = commit;
    useEffect(() => {
        const target = element.current;
        if (!target) {
            return undefined;
        }
        const onKeyDown = (event: KeyboardEvent): void => {
            if (isSaveKey(event)) {
                latest.current();
            }
        };
        target.addEventListener("keydown", onKeyDown);
        return () => target.removeEventListener("keydown", onKeyDown);
    }, [element, rebind]);
};
