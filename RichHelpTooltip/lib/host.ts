import { text } from "./util";

/** The record a form is showing. */
export interface RecordRef {
    entityName: string;
    id: string;
    /** The record's primary name, when the host passes it. */
    name?: string;
}

/**
 * `mode.contextInfo` (and `page` on newer hosts) are not in the typings, but
 * they are what the model-driven host passes.
 */
type HostContext = {
    mode?: { contextInfo?: { entityId?: string; entityTypeName?: string; entityRecordName?: string } };
    page?: { entityId?: string; entityTypeName?: string };
};

/** A GUID without braces, lower case; null when empty. */
export const cleanId = (id: string | null | undefined): string | null => {
    const value = (id ?? "").replace(/[{}]/g, "").trim().toLowerCase();
    return value === "" ? null : value;
};

/** The table the form is on; known for new records too. */
export const currentEntityName = (context: unknown): string | null => {
    const ctx = context as HostContext;
    return text(ctx.mode?.contextInfo?.entityTypeName) ?? text(ctx.page?.entityTypeName);
};

/** The record the form is showing; null for a new record (no id yet). */
export const currentRecord = (context: unknown): RecordRef | null => {
    const ctx = context as HostContext;
    const entityName = currentEntityName(context);
    const id = cleanId(ctx.mode?.contextInfo?.entityId ?? ctx.page?.entityId);
    const name = text(ctx.mode?.contextInfo?.entityRecordName) ?? undefined;
    return entityName !== null && id !== null ? { entityName, id, ...(name ? { name } : {}) } : null;
};
