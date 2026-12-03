import { MutableRefObject, useLayoutEffect, useRef, useState } from "react";

/** What the editors are told about the host's value (see index.ts). */
export interface HostSync {
    /**
     * Goes up with every updateView whose value the control took. The value
     * may be the same as before (an OnChange that put it back), so this, and
     * not a change of value, is what says the host has spoken.
     */
    tick: number;
    /** A commit the host has not read yet: the value it carries is old. */
    pending: () => boolean;
}

export interface Draft {
    text: string;
    /** The user typed something that is not written yet. */
    edited: MutableRefObject<boolean>;
    /** What the user types. */
    type: (text: string) => void;
    /** After a commit: show what was written until the host sends its own. */
    settle: (text: string) => void;
    /** Back to the host's value, unless something is typed or a commit is on its way. */
    refresh: () => void;
}

/**
 * The text in an editor and how it follows the host, like the native field:
 *
 * - while the user has typed nothing, it shows the host's value, focused or
 *   not, so a script or a refresh that changes the value is seen, and leaving
 *   the field writes nothing back over it;
 * - once the user types, the host no longer replaces the text until it is
 *   committed;
 * - after a commit, the next value the host sends is shown, even when it is
 *   the old one (an OnChange that rejected the new value).
 */
export const useDraft = (hostText: string, { tick, pending }: HostSync): Draft => {
    const [text, setText] = useState(hostText);
    const edited = useRef(false);
    const latest = useRef(hostText);
    latest.current = hostText;

    // Before paint, so the old value never shows for a frame.
    useLayoutEffect(() => {
        if (!edited.current && !pending()) {
            setText(hostText);
        }
    }, [hostText, tick, pending]);

    return {
        text,
        edited,
        type: (next) => {
            edited.current = true;
            setText(next);
        },
        settle: (next) => {
            edited.current = false;
            setText(next);
        },
        refresh: () => {
            if (!edited.current && !pending()) {
                setText(latest.current);
            }
        },
    };
};
