import { ColumnKind, fetchColumnKind, isComplete, MetadataUtils, sameOriginFetcher } from "../lib/column-kind";
import { NumberFieldConfig } from "../lib/config";
import { CurrencyInfo, CurrencyWebApi, fetchCurrency, fetchPricingPrecision } from "../lib/currency";
import { RecordRef } from "../lib/host";
import { MoneyPrecision } from "../lib/number";
import { useLookup } from "./use-lookup";

/** Only what this needs from the PCF context. */
export interface MetadataContext {
    utils: unknown;
    webAPI: unknown;
    userSettings: { userId: string };
}

export interface NumberMetadata {
    /** The column's kind and decimals: its PCF metadata, completed by a lookup when that lacks something. */
    kind: ColumnKind | null;
    /** False while that lookup runs. */
    kindResolved: boolean;
    /** Money: the currency's symbol, once known. */
    currencySymbol: string | null;
    /** Money: the decimals its PrecisionSource points to. */
    money: MoneyPrecision;
}

/**
 * What the number editor needs beyond the column's PCF metadata: the kind and
 * decimals when that metadata lacks them (lib/column-kind), and for money the
 * currency and the decimals it takes (lib/currency). Each lookup is keyed on
 * what it depends on, so another record or currency looks it up again.
 */
export const useNumberMetadata = (
    context: MetadataContext,
    number: NumberFieldConfig | null,
    record: RecordRef | null,
): NumberMetadata => {
    const hint = number?.kindHint ?? null;
    const entityName = number?.entityName ?? null;
    const columnName = number?.columnName ?? null;
    const lookUp = number !== null && entityName !== null && columnName !== null && !isComplete(hint);
    const fetched = useLookup<ColumnKind>(
        lookUp ? `${entityName}.${columnName}` : null,
        () => fetchColumnKind(
            context.utils as MetadataUtils,
            sameOriginFetcher(),
            entityName ?? "",
            columnName ?? "",
            hint,
        ),
    );
    const kind = fetched.value ?? hint;
    const isMoney = kind?.kind === "money";
    const precisionSource = kind?.precisionSource ?? null;
    // Until the metadata says, the name: Dataverse names them "<column>_base".
    const isBase = kind?.isBase ?? (columnName?.endsWith("_base") === true);

    const webApi = context.webAPI as CurrencyWebApi;
    const formCurrencyId = number?.currencyId ?? null;
    const currency = useLookup<CurrencyInfo>(
        isMoney
            ? `${record ? `${record.entityName}:${record.id}` : "new"}|${formCurrencyId ?? ""}|${isBase ? "base" : ""}`
            : null,
        () => fetchCurrency(webApi, record, context.userSettings.userId, formCurrencyId, isBase),
    );
    // Only asked for a column that takes the organization's pricing decimals.
    const pricing = useLookup<number>(
        isMoney && precisionSource === 1 ? "pricing" : null,
        () => fetchPricingPrecision(webApi),
    );

    // The currency's decimals (2, the default source) or the organization's
    // (1); with its own Precision (0), or when unknown, the column's.
    const source = precisionSource === 2
        ? { precision: currency.value?.precision ?? null, resolved: currency.resolved }
        : precisionSource === 1
            ? { precision: pricing.value, resolved: pricing.resolved }
            : { precision: null, resolved: true };
    const money: MoneyPrecision = isMoney
        ? { precision: source.precision, resolved: fetched.resolved && source.resolved }
        : { precision: null, resolved: true };

    return { kind, kindResolved: fetched.resolved, currencySymbol: currency.value?.symbol ?? null, money };
};
