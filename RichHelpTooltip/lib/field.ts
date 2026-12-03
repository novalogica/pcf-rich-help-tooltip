import { clampInt } from "./util";

export type FieldLayout = "auto" | "singleline" | "multiline";

/** Longest a SingleLine.Text column can be, so anything above proves Multiple. */
const SINGLE_LINE_MAX_LENGTH = 4000;

const DEFAULT_FIELD_ROWS = 4;
const MIN_FIELD_ROWS = 1;
const MAX_FIELD_ROWS = 20;

/**
 * What a model-driven app shows in an empty field, single or multi-line. Used
 * as the placeholder so a blank field reads like the native ones beside it.
 */
export const EMPTY_VALUE_PLACEHOLDER = "---";

/**
 * Input or textarea. The maker's `Editor layout` wins; on Auto it is a textarea
 * only when `MaxLength` exceeds what a single-line column allows, or the type
 * is `SingleLine.TextArea`. The type alone is not trusted (type-group).
 */
export const resolveMultiline = (
    layout: FieldLayout,
    type: string | null | undefined,
    maxLength: number | null | undefined,
): boolean => {
    if (layout === "singleline") {
        return false;
    }
    if (layout === "multiline") {
        return true;
    }
    if (typeof maxLength === "number" && maxLength > SINGLE_LINE_MAX_LENGTH) {
        return true;
    }
    return type === "SingleLine.TextArea";
};

export const clampRows = (value: number | null | undefined): number =>
    clampInt(value, MIN_FIELD_ROWS, MAX_FIELD_ROWS, DEFAULT_FIELD_ROWS);

/** SystemRequired (1) and ApplicationRequired (2); Recommended (3) is not. */
export const isRequiredLevel = (level: number | null | undefined): boolean =>
    level === 1 || level === 2;
