/** The parts of a keydown this needs; React's KeyboardEvent fits. */
export interface KeyLike {
    key: string;
    keyCode?: number;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
    nativeEvent?: { isComposing?: boolean };
}

/**
 * Enter that confirms the field, not the Enter that ends an IME composition
 * (accents on some layouts, Japanese, Chinese…). Safari reports that one as
 * keyCode 229 rather than with isComposing.
 */
export const isCommitKey = (event: KeyLike): boolean =>
    event.key === "Enter" && event.nativeEvent?.isComposing !== true && event.keyCode !== 229;

/** Ctrl+S (Cmd+S on a Mac): the form saves, so what is typed must go in first. */
export const isSaveKey = (event: KeyLike): boolean =>
    (event.ctrlKey === true || event.metaKey === true) && event.altKey !== true && event.key.toLowerCase() === "s";
