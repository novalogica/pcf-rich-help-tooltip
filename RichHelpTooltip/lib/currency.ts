/**
 * A money column's currency symbol and decimals, and the organization's
 * pricing decimals, read with the Web API (PCF does not reliably give the
 * symbol). The currency is, in order: the one picked on the form
 * (`transactionCurrency` input), the saved record's, else the one Dataverse
 * will stamp (the user's default, else the organization's base). A "(Base)"
 * column always uses the base currency. If the saved record's currency cannot
 * be read, no symbol is shown rather than a guess.
 *
 * Each request waits at most five seconds. Cached for the session:
 * currencies, the organization, default currencies. The record's currency
 * only while its request runs. Failures are not kept.
 */

import { cleanId, RecordRef } from "./host";
import { inTime, text } from "./util";

/** Only the Web API calls this needs. */
export interface CurrencyWebApi {
    retrieveRecord(entityType: string, id: string, options?: string): Promise<Record<string, unknown>>;
    retrieveMultipleRecords(entityType: string, options?: string): Promise<{ entities: Record<string, unknown>[] }>;
}

/** The currency a money column shows. */
export interface CurrencyInfo {
    /** Null when the currency could not be told: then no symbol is shown. */
    symbol: string | null;
    precision: number | null;
}

interface OrganizationDetails {
    baseCurrencyId: string | null;
    pricingPrecision: number | null;
}

const NO_CURRENCY: CurrencyInfo = { symbol: null, precision: null };

const currencyById = new Map<string, Promise<CurrencyInfo>>();
const defaultCurrency = new Map<string, Promise<string | null>>();
const recordCurrency = new Map<string, Promise<string | null>>();
const organizationCache = new Map<string, Promise<OrganizationDetails>>();

const decimals = (value: unknown): number | null =>
    typeof value === "number" && isFinite(value) && value >= 0 ? Math.round(value) : null;

/** One request per key, kept once it succeeds; a failure is forgotten so it can be retried. */
const shared = <T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>): Promise<T> => {
    let pending = cache.get(key);
    if (!pending) {
        pending = load();
        cache.set(key, pending);
        pending.catch(() => cache.delete(key));
    }
    return pending;
};

/** One request per key while it runs; the next call after it settles asks again. */
const inFlight = <T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>): Promise<T> => {
    let pending = cache.get(key);
    if (!pending) {
        pending = load();
        cache.set(key, pending);
        // The caller sees the failure; this copy only clears the slot.
        pending.finally(() => cache.delete(key)).catch(() => undefined);
    }
    return pending;
};

const currencyDetails = (webApi: CurrencyWebApi, currencyId: string): Promise<CurrencyInfo> =>
    shared(currencyById, currencyId, async () => {
        const currency = await inTime(webApi.retrieveRecord(
            "transactioncurrency",
            currencyId,
            "?$select=currencysymbol,currencyprecision",
        ));
        return { symbol: text(currency.currencysymbol), precision: decimals(currency.currencyprecision) };
    });

/** The base currency and the pricing decimals, one request for the session. */
const organizationDetails = (webApi: CurrencyWebApi): Promise<OrganizationDetails> =>
    shared(organizationCache, "organization", async () => {
        const orgs = await inTime(webApi.retrieveMultipleRecords(
            "organization",
            "?$select=_basecurrencyid_value,pricingdecimalprecision",
        ));
        const org = orgs.entities[0];
        return {
            baseCurrencyId: cleanId(text(org?._basecurrencyid_value)),
            pricingPrecision: decimals(org?.pricingdecimalprecision),
        };
    });

/** The user's default currency, else the organization's base currency. */
const defaultCurrencyId = (webApi: CurrencyWebApi, userId: string): Promise<string | null> =>
    shared(defaultCurrency, userId, async () => {
        const settings = await inTime(webApi.retrieveMultipleRecords(
            "usersettings",
            `?$select=_transactioncurrencyid_value&$filter=systemuserid eq ${userId}`,
        ));
        const id = cleanId(text(settings.entities[0]?._transactioncurrencyid_value));
        return id ?? (await organizationDetails(webApi)).baseCurrencyId;
    });

const currencyOfRecord = (webApi: CurrencyWebApi, record: RecordRef): Promise<string | null> =>
    inFlight(recordCurrency, `${record.entityName}:${record.id}`, async () => {
        const row = await inTime(webApi.retrieveRecord(record.entityName, record.id, "?$select=_transactioncurrencyid_value"));
        return cleanId(text(row._transactioncurrencyid_value));
    });

/** The record's currency (see the top of this file); throws when the record's could not be read. */
const currencyIdFor = async (
    webApi: CurrencyWebApi,
    record: RecordRef | null,
    userId: string | null | undefined,
    formCurrencyId: string | null,
): Promise<string | null> => {
    let currencyId = cleanId(formCurrencyId);
    if (currencyId === null && record !== null) {
        // A failure here throws: the record has a currency we could not see.
        currencyId = await currencyOfRecord(webApi, record);
    }
    const user = cleanId(userId);
    if (currencyId === null && user !== null) {
        currencyId = await defaultCurrencyId(webApi, user);
    }
    return currencyId;
};

/** The currency a money column shows; no symbol and no decimals when it cannot be told. */
export const fetchCurrency = async (
    webApi: CurrencyWebApi,
    record: RecordRef | null,
    userId: string | null | undefined,
    /** The currency picked on the form, when the control is bound to it. */
    formCurrencyId: string | null = null,
    /** A "(Base)" column: the organization's base currency, whatever the record's. */
    base = false,
): Promise<CurrencyInfo> => {
    try {
        const currencyId = base
            ? (await organizationDetails(webApi)).baseCurrencyId
            : await currencyIdFor(webApi, record, userId, formCurrencyId);
        return currencyId === null ? NO_CURRENCY : await currencyDetails(webApi, currencyId);
    } catch {
        return NO_CURRENCY;
    }
};

/** The organization's pricing decimals; null when they cannot be read. */
export const fetchPricingPrecision = (webApi: CurrencyWebApi): Promise<number | null> =>
    organizationDetails(webApi).then((organization) => organization.pricingPrecision, () => null);
