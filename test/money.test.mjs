import { test } from "node:test";
import assert from "node:assert/strict";
import { lib } from "./support/lib.mjs";

const { fetchCurrency, fetchPricingPrecision } = lib("currency");

// The organization is read once for the session, so every test here sees the
// same one: EUR as the base currency, 3 pricing decimals.
const ORG = { _basecurrencyid_value: "eur", pricingdecimalprecision: 3 };
const CURRENCIES = {
    eur: { currencysymbol: "€", currencyprecision: 2 },
    jpy: { currencysymbol: "¥", currencyprecision: 0 },
    xts: { currencysymbol: "XTS", currencyprecision: 4 },
};

const fakeWebApi = ({ records = {}, failing = new Set(), orgFails = false } = {}) => {
    const calls = { record: 0, currency: 0, org: 0 };
    return {
        calls,
        retrieveRecord: async (entity, id) => {
            await Promise.resolve();
            if (entity === "transactioncurrency") {
                calls.currency++;
                if (failing.has(id)) throw new Error("network");
                return CURRENCIES[id] ?? {};
            }
            calls.record++;
            if (failing.has(id)) throw new Error("network");
            return { _transactioncurrencyid_value: records[id] ?? null };
        },
        retrieveMultipleRecords: async (entity) => {
            await Promise.resolve();
            if (entity === "organization") {
                calls.org++;
                if (orgFails) throw new Error("network");
                return { entities: [ORG] };
            }
            return { entities: [{ _transactioncurrencyid_value: null }] };
        },
    };
};

let next = 0;
const record = () => ({ entityName: "account", id: `rec-${++next}` });

test("the organization failing first is not kept: the next lookup asks again", async () => {
    const rec = record();
    const failing = fakeWebApi({ records: { [rec.id]: "jpy" }, orgFails: true });
    assert.equal(await fetchPricingPrecision(failing), null);
    // The currency still comes through without the organization.
    assert.deepEqual(await fetchCurrency(failing, rec, "user"), { symbol: "¥", precision: 0 });
    const api = fakeWebApi({ records: { [rec.id]: "jpy" } });
    assert.equal(await fetchPricingPrecision(api), 3);
});

test("a JPY record gives ¥ and 0 decimals; the organization's pricing decimals are 3", async () => {
    const rec = record();
    const api = fakeWebApi({ records: { [rec.id]: "jpy" } });
    assert.deepEqual(await fetchCurrency(api, rec, "user"), { symbol: "¥", precision: 0 });
    assert.equal(await fetchPricingPrecision(api), 3);
});

test("a 4-decimal currency gives its 4 decimals", async () => {
    const rec = record();
    const api = fakeWebApi({ records: { [rec.id]: "xts" } });
    assert.equal((await fetchCurrency(api, rec, "user")).precision, 4);
});

test("a (Base) column is in the base currency, whatever the record's", async () => {
    const rec = record();
    const api = fakeWebApi({ records: { [rec.id]: "jpy" } });
    assert.deepEqual(await fetchCurrency(api, rec, "user", null, true), { symbol: "€", precision: 2 });
    assert.equal(api.calls.record, 0, "the record's currency is not needed");
});

test("the currency picked on the form wins", async () => {
    const rec = record();
    const api = fakeWebApi({ records: { [rec.id]: "eur" } });
    assert.equal((await fetchCurrency(api, rec, "user", "{XTS}")).symbol, "XTS");
});

test("the record's currency cannot be read, no symbol and no currency decimals", async () => {
    const rec = record();
    const api = fakeWebApi({ failing: new Set([rec.id]) });
    assert.deepEqual(await fetchCurrency(api, rec, "user"), { symbol: null, precision: null });
});
