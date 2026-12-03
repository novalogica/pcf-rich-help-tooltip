/**
 * Whether a number column is whole, decimal, float or money, and its decimals.
 * `column.type` is not trusted (through a type-group it reports the group's
 * last type). The answer comes from, in order:
 *
 * 1. the column's own PCF metadata (`kindFromAttribute`), synchronously;
 * 2. `utils.getEntityMetadata`, whose result shape is undocumented;
 * 3. the Web API metadata endpoint: the type if still unknown, then in one
 *    request whatever is still missing.
 *
 * Each request waits at most five seconds. Complete answers are cached per
 * column for the session; a failure or an incomplete answer is asked again on
 * the next form. Money columns also carry `PrecisionSource` and whether they
 * are "(Base)".
 */

import { inTime } from "./util";

type NumberKind = "whole" | "decimal" | "float" | "money";

export interface ColumnKind {
    kind: NumberKind;
    /** Digits after the decimal separator, when the metadata says. */
    precision: number | null;
    /** Money only, when the metadata says. */
    precisionSource?: PrecisionSource | null;
    /** Money only: a "(Base)" column, in the organization's base currency. */
    isBase?: boolean | null;
}

/**
 * Where a money column takes its decimals from: 0 its own Precision, 1 the
 * organization's pricing decimals, 2 the record's currency (the default).
 */
export type PrecisionSource = 0 | 1 | 2;

interface MoneyDetails {
    precisionSource: PrecisionSource | null;
    isBase: boolean | null;
}

/** Only what this needs from context.utils, which the typings leave out. */
export interface MetadataUtils {
    getEntityMetadata(entityName: string, attributes?: string[]): Promise<unknown>;
}

type Fetcher = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

// AttributeType as a number (AttributeTypeCode), as the Web API's string, or
// as the lower-case `Type` the model-driven client uses ("money", "integer").
// Keys are lower case; lookups lower-case the value.
const KIND_BY_TYPE: Record<string, NumberKind> = {
    "5": "whole", integer: "whole", int: "whole",
    "3": "decimal", decimal: "decimal",
    "4": "float", double: "float", float: "float",
    "8": "money", money: "money", currency: "money",
};

const kindOf = (value: unknown): NumberKind | undefined =>
    value === undefined || value === null
        ? undefined
        : KIND_BY_TYPE[String(value).toLowerCase().replace(/type$/, "")];

type Loose = Record<string, unknown> | undefined;

const field = (value: unknown, name: string): unknown => (value as Loose)?.[name];

/** The attribute inside an EntityMetadata result, whichever shape the host uses. */
const attributeOf = (metadata: unknown, name: string): unknown => {
    const attributes = field(metadata, "Attributes") as Loose & { get?: (key: string) => unknown };
    if (!attributes) {
        return undefined;
    }
    if (typeof attributes.get === "function") {
        const found = attributes.get(name);
        if (found) {
            return found;
        }
    }
    return attributes[name] ?? field(field(attributes, "_collection"), name);
};

const precisionSourceOf = (value: unknown): PrecisionSource | null =>
    value === 0 || value === 1 || value === 2 ? value : null;

/** PrecisionSource and IsBaseCurrency, wherever the attribute's shape keeps them. */
const moneyDetailsOf = (attribute: unknown): MoneyDetails => {
    const descriptor = field(attribute, "attributeDescriptor") ?? attribute;
    const isBase = field(descriptor, "IsBaseCurrency") ?? field(attribute, "IsBaseCurrency");
    return {
        precisionSource: precisionSourceOf(field(descriptor, "PrecisionSource") ?? field(attribute, "PrecisionSource")),
        isBase: typeof isBase === "boolean" ? isBase : null,
    };
};

const precisionOf = (attribute: unknown): number | null => {
    const descriptor = field(attribute, "attributeDescriptor") ?? attribute;
    const precision = field(descriptor, "Precision") ?? field(attribute, "Precision");
    return typeof precision === "number" ? precision : null;
};

export const kindFromAttribute = (attribute: unknown): ColumnKind | null => {
    const descriptor = field(attribute, "attributeDescriptor") ?? attribute;
    const typeName = field(descriptor, "AttributeTypeName");
    const kind = kindOf(field(descriptor, "AttributeType")) ??
        kindOf(field(attribute, "AttributeType")) ??
        kindOf(field(typeName, "Value") ?? field(typeName, "value")) ??
        kindOf(field(descriptor, "Type")) ??
        kindOf(field(attribute, "Type"));
    if (!kind) {
        return null;
    }
    return {
        kind,
        precision: kind === "whole" ? 0 : precisionOf(attribute),
        ...(kind === "money" ? moneyDetailsOf(attribute) : {}),
    };
};

/** `known` with what it lacks taken from `attribute`; with nothing known, what `attribute` says. */
const completeFrom = (known: ColumnKind | null, attribute: unknown): ColumnKind | null => {
    if (known === null) {
        return kindFromAttribute(attribute);
    }
    const precision = known.precision ?? precisionOf(attribute);
    if (known.kind !== "money") {
        return { ...known, precision };
    }
    const details = moneyDetailsOf(attribute);
    return {
        ...known,
        precision,
        precisionSource: known.precisionSource ?? details.precisionSource,
        isBase: known.isBase ?? details.isBase,
    };
};

/** The metadata properties `kind` still lacks; none for a complete answer. */
const missingOf = (kind: ColumnKind): string[] => [
    ...(kind.kind !== "whole" && kind.precision === null ? ["Precision"] : []),
    ...(kind.kind === "money" && (kind.precisionSource ?? null) === null ? ["PrecisionSource"] : []),
    ...(kind.kind === "money" && (kind.isBase ?? null) === null ? ["IsBaseCurrency"] : []),
];

/** Whether `kind` says all the editor needs; then nothing is looked up. */
export const isComplete = (kind: ColumnKind | null): boolean => kind !== null && missingOf(kind).length === 0;

/** Same-origin Web API requests for the metadata fallbacks, where fetch exists. */
export const sameOriginFetcher = (): Fetcher | null =>
    typeof fetch === "function"
        ? (url: string) => fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" } })
        : null;

/** One attribute's metadata URL; `cast` reads properties only a derived type has. */
const attributeUrl = (entityName: string, columnName: string, query: string, cast = ""): string =>
    `/api/data/v9.2/EntityDefinitions(LogicalName='${encodeURIComponent(entityName)}')` +
    `/Attributes(LogicalName='${encodeURIComponent(columnName)}')${cast}?${query}`;

const fromWebApi = async <T>(fetcher: Fetcher, url: string, read: (attribute: unknown) => T): Promise<T | null> => {
    const response = await fetcher(url);
    return response.ok ? read(await response.json()) : null;
};

const kindFromWebApi = (fetcher: Fetcher, entityName: string, columnName: string): Promise<ColumnKind | null> =>
    fromWebApi(fetcher, attributeUrl(entityName, columnName, "$select=AttributeType"), kindFromAttribute);

// Precision, PrecisionSource and IsBaseCurrency are only on the derived types.
const DERIVED_TYPE: Record<NumberKind, string | null> = {
    whole: null,
    decimal: "DecimalAttributeMetadata",
    float: "DoubleAttributeMetadata",
    money: "MoneyAttributeMetadata",
};

/** `kind` with what it lacks asked from the Web API in one request; unchanged when that fails. */
const completeFromWebApi = async (
    fetcher: Fetcher,
    entityName: string,
    columnName: string,
    kind: ColumnKind,
): Promise<ColumnKind> => {
    const missing = missingOf(kind);
    const type = DERIVED_TYPE[kind.kind];
    if (missing.length === 0 || type === null) {
        return kind;
    }
    const url = attributeUrl(entityName, columnName, `$select=${missing.join(",")}`, `/Microsoft.Dynamics.CRM.${type}`);
    const attribute = await inTime(fromWebApi(fetcher, url, (found) => found)).catch(() => null);
    return attribute === null ? kind : completeFrom(kind, attribute) ?? kind;
};

/**
 * Caches a lookup per column for the session, but only what `keep` accepts:
 * a failure, a timeout or an incomplete answer is asked again the next time a
 * form needs it.
 */
const remember = <T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>, keep: (value: T) => boolean): Promise<T> => {
    let pending = cache.get(key);
    if (!pending) {
        pending = load();
        cache.set(key, pending);
        pending
            .then((value) => keep(value) || cache.delete(key))
            .catch(() => cache.delete(key));
    }
    return pending;
};

/** The column from `utils.getEntityMetadata`; undefined when the host has no answer. */
const tableAttributes = new Map<string, Promise<unknown>>();
const tableAttribute = (utils: MetadataUtils, entityName: string, columnName: string): Promise<unknown> =>
    remember(
        tableAttributes,
        `${entityName}.${columnName}`,
        // Inside then(): the host throws synchronously when a feature is not
        // declared, which would otherwise skip the fallbacks.
        () => inTime(Promise.resolve().then(() => utils.getEntityMetadata(entityName, [columnName])))
            .then((metadata) => attributeOf(metadata, columnName)),
        () => true,
    );

const cache = new Map<string, Promise<ColumnKind | null>>();

/**
 * The column's kind and decimals, starting from what its PCF metadata gave
 * (`known`, whose values stand): the table metadata, then the Web API. A
 * money column comes with its PrecisionSource and IsBaseCurrency. What is
 * known (or null) when nothing more answers in time; the editor then falls
 * back to what the PCF gave.
 */
export const fetchColumnKind = (
    utils: MetadataUtils,
    fetcher: Fetcher | null,
    entityName: string,
    columnName: string,
    known: ColumnKind | null = null,
): Promise<ColumnKind | null> =>
    remember(
        cache,
        `${entityName}.${columnName}`,
        async () => {
            let kind = await tableAttribute(utils, entityName, columnName)
                .then((attribute) => completeFrom(known, attribute))
                .catch(() => known);
            if (kind === null && fetcher) {
                kind = await inTime(kindFromWebApi(fetcher, entityName, columnName)).catch(() => null);
            }
            return kind !== null && fetcher ? completeFromWebApi(fetcher, entityName, columnName, kind) : kind;
        },
        isComplete,
    ).catch(() => known);
