import { test } from "node:test";
import assert from "node:assert/strict";
import { lib } from "./support/lib.mjs";

const { fetchCurrency, fetchPricingPrecision } = lib("currency");

const symbolOf = async (...args) => (await fetchCurrency(...args)).symbol;

// The organization is read once for the session, so every fake here answers
// with the same one; its base currency has the symbol "B".
const BASE = "base-currency";

// The other caches live for the module's lifetime, so every test uses its own ids.
let next = 0;
const ids = () => {
    next++;
    return {
        record: { entityName: "account", id: `rec-${next}` },
        user: `user-${next}`,
        eur: `eur-${next}`,
        usd: `usd-${next}`,
    };
};

/** A fake Web API: answers from `data`, throws for ids in `failing`, and counts calls. */
const fakeWebApi = ({ records = {}, symbols = {}, userCurrency = {}, failing = new Set() }) => {
    const calls = { record: 0, symbol: 0, user: 0, org: 0, orgQueries: [] };
    const api = {
        calls,
        retrieveRecord: async (entity, id) => {
            await Promise.resolve();
            if (entity === "transactioncurrency") {
                calls.symbol++;
                if (failing.has(id)) throw new Error("network");
                return { currencysymbol: id === BASE ? "B" : symbols[id], currencyprecision: 2 };
            }
            calls.record++;
            if (failing.has(id)) throw new Error("network");
            return { _transactioncurrencyid_value: records[id] ?? null };
        },
        retrieveMultipleRecords: async (entity, options) => {
            await Promise.resolve();
            if (entity === "usersettings") {
                calls.user++;
                const user = /systemuserid eq (.+)$/.exec(options)[1];
                if (failing.has(user)) throw new Error("network");
                return { entities: [{ _transactioncurrencyid_value: userCurrency[user] ?? null }] };
            }
            calls.org++;
            calls.orgQueries.push(options);
            return { entities: [{ _basecurrencyid_value: BASE, pricingdecimalprecision: 2 }] };
        },
    };
    return api;
};

// First in the file: the organization is kept for the session once it answers.
test("pricing decimals that never come end after five seconds, and are asked again next time", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const api = fakeWebApi({});
    const answer = api.retrieveMultipleRecords;
    api.retrieveMultipleRecords = () => new Promise(() => {});
    const result = fetchPricingPrecision(api);
    await Promise.resolve();
    t.mock.timers.tick(5000);
    assert.equal(await result, null);
    api.retrieveMultipleRecords = answer;
    assert.equal(await fetchPricingPrecision(api), 2);
});

test("saved record: its own currency's symbol", async () => {
    const id = ids();
    const api = fakeWebApi({ records: { [id.record.id]: id.eur }, symbols: { [id.eur]: "€" } });
    assert.equal(await symbolOf(api, id.record, id.user), "€");
});

test("the saved record's currency cannot be read: no symbol, not the user's default", async () => {
    const id = ids();
    const api = fakeWebApi({
        userCurrency: { [id.user]: id.usd },
        symbols: { [id.usd]: "$" },
        failing: new Set([id.record.id]),
    });
    assert.equal(await symbolOf(api, id.record, id.user), null);
    assert.equal(api.calls.user, 0, "the default currency is not asked");
});

test("new record: the user's default currency, else the organization's base", async () => {
    const id = ids();
    const withUser = fakeWebApi({ userCurrency: { [id.user]: id.usd }, symbols: { [id.usd]: "$" } });
    assert.equal(await symbolOf(withUser, null, id.user), "$");

    const other = ids();
    assert.equal(await symbolOf(fakeWebApi({}), null, other.user), "B");
});

test("the organization is read once, for the base currency and the pricing decimals alike", async () => {
    const id = ids();
    const api = fakeWebApi({});
    assert.equal(await symbolOf(api, null, id.user), "B");
    assert.equal(await fetchPricingPrecision(api), 2);
    // Only the shared, cached request: no separate one for the default currency.
    assert.deepEqual(
        api.calls.orgQueries.filter((q) => !q.includes("pricingdecimalprecision")),
        [],
    );
});

test("the record's currency does not ask the organization", async () => {
    const id = ids();
    const api = fakeWebApi({ records: { [id.record.id]: id.eur }, symbols: { [id.eur]: "€" } });
    api.retrieveMultipleRecords = () => new Promise(() => {});
    assert.equal(await symbolOf(api, id.record, id.user), "€");
});

test("a currency request that never answers ends after five seconds, and is asked again next time", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const id = ids();
    const api = fakeWebApi({ records: { [id.record.id]: id.eur }, symbols: { [id.eur]: "€" } });
    const answer = api.retrieveRecord;
    let reached;
    const hanging = new Promise((resolve) => { reached = resolve; });
    api.retrieveRecord = (entity, ...rest) => {
        if (entity !== "transactioncurrency") return answer(entity, ...rest);
        reached();
        return new Promise(() => {});
    };
    const first = fetchCurrency(api, id.record, id.user);
    await hanging;
    t.mock.timers.tick(5000);
    assert.deepEqual(await first, { symbol: null, precision: null });
    api.retrieveRecord = answer;
    assert.equal(await symbolOf(api, id.record, id.user), "€");
});

test("a record read that never answers ends too", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const id = ids();
    const api = fakeWebApi({});
    let reached;
    const hanging = new Promise((resolve) => { reached = resolve; });
    api.retrieveRecord = () => { reached(); return new Promise(() => {}); };
    const result = fetchCurrency(api, id.record, id.user);
    await hanging;
    t.mock.timers.tick(5000);
    assert.deepEqual(await result, { symbol: null, precision: null });
});

test("saved record with no currency yet: the one Dataverse will stamp", async () => {
    const id = ids();
    const api = fakeWebApi({ userCurrency: { [id.user]: id.usd }, symbols: { [id.usd]: "$" } });
    assert.equal(await symbolOf(api, id.record, id.user), "$");
});

test("the currency picked on the form wins, without reading the record", async () => {
    const id = ids();
    const api = fakeWebApi({ records: { [id.record.id]: id.usd }, symbols: { [id.eur]: "€", [id.usd]: "$" } });
    assert.equal(await symbolOf(api, id.record, id.user, `{${id.eur.toUpperCase()}}`), "€");
    assert.equal(api.calls.record, 0);
});

test("a failed symbol lookup is retried next time", async () => {
    const id = ids();
    const failing = new Set([id.eur]);
    const api = fakeWebApi({ records: { [id.record.id]: id.eur }, symbols: { [id.eur]: "€" }, failing });
    assert.equal(await symbolOf(api, id.record, id.user), null);
    failing.delete(id.eur);
    assert.equal(await symbolOf(api, id.record, id.user), "€");
    assert.equal(api.calls.symbol, 2);
});

test("a failed default-currency lookup is retried next time", async () => {
    const id = ids();
    const failing = new Set([id.user]);
    const api = fakeWebApi({ userCurrency: { [id.user]: id.usd }, symbols: { [id.usd]: "$" }, failing });
    assert.equal(await symbolOf(api, null, id.user), null);
    failing.delete(id.user);
    assert.equal(await symbolOf(api, null, id.user), "$");
});

test("three money fields of one record read it once, and the symbol once", async () => {
    const id = ids();
    const api = fakeWebApi({ records: { [id.record.id]: id.eur }, symbols: { [id.eur]: "€" } });
    const symbols = await Promise.all([1, 2, 3].map(() => symbolOf(api, id.record, id.user)));
    assert.deepEqual(symbols, ["€", "€", "€"]);
    assert.equal(api.calls.record, 1);
    assert.equal(api.calls.symbol, 1);
});

test("the record's currency is not kept: a later lookup sees a change", async () => {
    const id = ids();
    const records = { [id.record.id]: id.eur };
    const api = fakeWebApi({ records, symbols: { [id.eur]: "€", [id.usd]: "$" } });
    assert.equal(await symbolOf(api, id.record, id.user), "€");
    records[id.record.id] = id.usd; // changed and saved elsewhere
    assert.equal(await symbolOf(api, id.record, id.user), "$");
    assert.equal(api.calls.record, 2);
});

test("symbols are kept: a second record in the same currency does not ask again", async () => {
    const id = ids();
    const other = { entityName: "account", id: `${id.record.id}-b` };
    const api = fakeWebApi({ records: { [id.record.id]: id.eur, [other.id]: id.eur }, symbols: { [id.eur]: "€" } });
    await symbolOf(api, id.record, id.user);
    await symbolOf(api, other, id.user);
    assert.equal(api.calls.symbol, 1);
});
