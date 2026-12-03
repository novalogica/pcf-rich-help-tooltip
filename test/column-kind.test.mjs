// The column's kind and decimals from the table metadata or the Web API.
// Answers are cached per column for the session (failures and incomplete
// answers are not), so each test uses its own column.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lib } from "./support/lib.mjs";

const { fetchColumnKind } = lib("column-kind");

/** A money kind as the column's PCF metadata gives it, without the details. */
const MONEY_HINT = { kind: "money", precision: 2, precisionSource: null, isBase: null };

/** A host whose getEntityMetadata answers with `attribute`, counting calls. */
const host = (attribute) => {
    const utils = {
        calls: 0,
        getEntityMetadata: async () => {
            utils.calls++;
            return { Attributes: { get: () => attribute } };
        },
    };
    return utils;
};

/** A Web API that answers each URL from `answers` (by a part of the URL), recording what it was asked. */
const webApi = (answers) => {
    const asked = [];
    const fetcher = async (url) => {
        asked.push(url);
        const match = Object.keys(answers).find((part) => url.includes(part));
        return match ? { ok: true, json: async () => answers[match] } : { ok: false, json: async () => ({}) };
    };
    return { fetcher, asked };
};

test("the table metadata says the kind", async () => {
    assert.deepEqual(
        await fetchColumnKind(host({ AttributeType: 3, Precision: 4 }), null, "account", "k1"),
        { kind: "decimal", precision: 4 },
    );
});

test("when the table metadata does not say, the Web API is asked for the type", async () => {
    const api = webApi({ "?$select=AttributeType": { AttributeType: "Integer" } });
    assert.deepEqual(await fetchColumnKind(host({}), api.fetcher, "account", "k2"), { kind: "whole", precision: 0 });
    assert.deepEqual(api.asked, ["/api/data/v9.2/EntityDefinitions(LogicalName='account')/Attributes(LogicalName='k2')?$select=AttributeType"]);
});

test("a host that never answers does not hold the kind forever; the Web API still gets its turn", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const hanging = { getEntityMetadata: () => new Promise(() => {}) };
    let asked;
    const reached = new Promise((resolve) => { asked = resolve; });
    const fetcher = async (url) => {
        asked(url);
        return { ok: true, json: async () => ({ AttributeType: "Decimal", Precision: 2 }) };
    };
    const result = fetchColumnKind(hanging, fetcher, "account", "k3");
    await Promise.resolve();
    t.mock.timers.tick(5000);
    await reached;
    assert.deepEqual(await result, { kind: "decimal", precision: 2 });
});

test("with nothing answering, the lookup ends (null) after five seconds", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const hanging = { getEntityMetadata: () => new Promise(() => {}) };
    const result = fetchColumnKind(hanging, null, "account", "k4");
    await Promise.resolve();
    t.mock.timers.tick(5000);
    assert.equal(await result, null);
});

test("a Web API request that never answers ends too", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let started;
    const requested = new Promise((resolve) => { started = resolve; });
    const result = fetchColumnKind(host({}), () => { started(); return new Promise(() => {}); }, "account", "k5");
    await requested;
    t.mock.timers.tick(5000);
    assert.equal(await result, null);
});

test("a host that throws (feature not declared) falls through to the Web API", async () => {
    const throwing = { getEntityMetadata: () => { throw new Error("Utility not declared"); } };
    const api = webApi({ "?$select=AttributeType": { AttributeType: "Double" } });
    assert.deepEqual(await fetchColumnKind(throwing, api.fetcher, "account", "k6"), { kind: "float", precision: null });
});

test("a money kind from the table comes with its PrecisionSource; the table is asked once", async () => {
    const utils = host({ AttributeType: 8, Precision: 2, PrecisionSource: 1, IsBaseCurrency: false });
    const kind = await fetchColumnKind(utils, null, "account", "m1");
    assert.deepEqual(kind, { kind: "money", precision: 2, precisionSource: 1, isBase: false });
    // Asked again with the PCF's own hint, the table is not asked again.
    assert.deepEqual(await fetchColumnKind(utils, null, "account", "m1", MONEY_HINT), kind);
    assert.equal(utils.calls, 1);
});

test("a money kind without PrecisionSource asks the Web API once and carries the answer", async () => {
    const utils = host({ AttributeType: 8, Precision: 2 });
    const api = webApi({ MoneyAttributeMetadata: { PrecisionSource: 2, IsBaseCurrency: true } });
    const kind = await fetchColumnKind(utils, api.fetcher, "account", "m2_base");
    assert.deepEqual(kind, { kind: "money", precision: 2, precisionSource: 2, isBase: true });
    assert.deepEqual(api.asked, [
        "/api/data/v9.2/EntityDefinitions(LogicalName='account')/Attributes(LogicalName='m2_base')" +
        "/Microsoft.Dynamics.CRM.MoneyAttributeMetadata?$select=PrecisionSource,IsBaseCurrency",
    ]);
});

test("a money kind from the Web API is completed by the money endpoint", async () => {
    const api = webApi({
        "?$select=AttributeType": { AttributeType: "Money", Precision: 4 },
        MoneyAttributeMetadata: { PrecisionSource: 0, IsBaseCurrency: false },
    });
    const kind = await fetchColumnKind(host({}), api.fetcher, "account", "m3");
    assert.deepEqual(kind, { kind: "money", precision: 4, precisionSource: 0, isBase: false });
    assert.equal(api.asked.length, 2);
});

test("a PCF hint and the table share one table request", async () => {
    const utils = host({ Type: "money", PrecisionSource: 2, IsBaseCurrency: false });
    await Promise.all([
        fetchColumnKind(utils, null, "account", "m4"),
        fetchColumnKind(utils, null, "account", "m4", MONEY_HINT),
    ]);
    assert.equal(utils.calls, 1);
});

test("the PCF hint's values stand; the table only fills what it lacks", async () => {
    const utils = host({ AttributeType: 8, Precision: 4, PrecisionSource: 1, IsBaseCurrency: false });
    assert.deepEqual(
        await fetchColumnKind(utils, null, "account", "m5", { ...MONEY_HINT, precisionSource: 2 }),
        { kind: "money", precision: 2, precisionSource: 2, isBase: false },
    );
});

test("a lookup that failed is asked again next time", async () => {
    const utils = {
        calls: 0,
        getEntityMetadata: async () => {
            utils.calls++;
            if (utils.calls === 1) throw new Error("network");
            return { Attributes: { get: () => ({ AttributeType: 3, Precision: 4 }) } };
        },
    };
    assert.equal(await fetchColumnKind(utils, null, "account", "f5a"), null);
    assert.deepEqual(await fetchColumnKind(utils, null, "account", "f5a"), { kind: "decimal", precision: 4 });
    assert.equal(utils.calls, 2);
});

test("a lookup that timed out is asked again next time", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let calls = 0;
    const utils = {
        getEntityMetadata: () => {
            calls++;
            return calls === 1
                ? new Promise(() => {})
                : Promise.resolve({ Attributes: { get: () => ({ AttributeType: 5 }) } });
        },
    };
    const first = fetchColumnKind(utils, null, "account", "f5b");
    await Promise.resolve();
    t.mock.timers.tick(5000);
    assert.equal(await first, null);
    assert.deepEqual(await fetchColumnKind(utils, null, "account", "f5b"), { kind: "whole", precision: 0 });
    assert.equal(calls, 2);
});

test("an answer is kept: the column is not asked again", async () => {
    const utils = host({ AttributeType: 3, Precision: 1 });
    await fetchColumnKind(utils, null, "account", "f5c");
    await fetchColumnKind(utils, null, "account", "f5c");
    assert.equal(utils.calls, 1);
});

test("money details the Web API could not give are asked again next time", async () => {
    const utils = host({ AttributeType: 8, Precision: 2 });
    let up = false;
    const asked = [];
    const fetcher = async (url) => {
        asked.push(url);
        return up
            ? { ok: true, json: async () => ({ PrecisionSource: 2, IsBaseCurrency: false }) }
            : { ok: false, json: async () => ({}) };
    };
    assert.deepEqual(await fetchColumnKind(utils, fetcher, "account", "f5d", MONEY_HINT), MONEY_HINT);
    up = true;
    assert.deepEqual(
        await fetchColumnKind(utils, fetcher, "account", "f5d", MONEY_HINT),
        { kind: "money", precision: 2, precisionSource: 2, isBase: false },
    );
    assert.equal(asked.length, 2);
    assert.equal(utils.calls, 1, "the table answered the first time: that answer is kept");
});

test("a decimal kind from the Web API without its decimals asks the decimal endpoint for them", async () => {
    const api = webApi({
        "?$select=AttributeType": { AttributeType: "Decimal" },
        DecimalAttributeMetadata: { Precision: 5 },
    });
    assert.deepEqual(await fetchColumnKind(host({}), api.fetcher, "account", "f4a"), { kind: "decimal", precision: 5 });
    assert.equal(
        api.asked[1],
        "/api/data/v9.2/EntityDefinitions(LogicalName='account')/Attributes(LogicalName='f4a')" +
        "/Microsoft.Dynamics.CRM.DecimalAttributeMetadata?$select=Precision",
    );
});

test("a float kind from the table without its decimals asks the float endpoint", async () => {
    const api = webApi({ DoubleAttributeMetadata: { Precision: 3 } });
    assert.deepEqual(await fetchColumnKind(host({ Type: "double" }), api.fetcher, "account", "f4b"), { kind: "float", precision: 3 });
    assert.deepEqual(api.asked.length, 1, "the type was known: only the decimals are asked");
});

test("a PCF hint without decimals is completed without asking for the type", async () => {
    const api = webApi({ DecimalAttributeMetadata: { Precision: 6 } });
    assert.deepEqual(
        await fetchColumnKind(host({}), api.fetcher, "account", "f4c", { kind: "decimal", precision: null }),
        { kind: "decimal", precision: 6 },
    );
    assert.equal(api.asked.length, 1);
});

test("whole numbers need no decimals", async () => {
    const api = webApi({});
    assert.deepEqual(await fetchColumnKind(host({ AttributeType: 5 }), api.fetcher, "account", "f4d"), { kind: "whole", precision: 0 });
    assert.deepEqual(api.asked, []);
});

test("a money column with PrecisionSource but no IsBaseCurrency asks for IsBaseCurrency", async () => {
    const api = webApi({ MoneyAttributeMetadata: { IsBaseCurrency: true } });
    const utils = host({ AttributeType: 8, Precision: 2, PrecisionSource: 2 });
    assert.deepEqual(
        await fetchColumnKind(utils, api.fetcher, "account", "f6a"),
        { kind: "money", precision: 2, precisionSource: 2, isBase: true },
    );
    assert.match(api.asked[0], /MoneyAttributeMetadata\?\$select=IsBaseCurrency$/);
});

test("until IsBaseCurrency is known, the answer is not kept", async () => {
    const utils = host({ AttributeType: 8, Precision: 2, PrecisionSource: 2 });
    await fetchColumnKind(utils, null, "account", "f6b");
    await fetchColumnKind(utils, null, "account", "f6b");
    assert.equal(utils.calls, 1, "the table answer itself is kept");
    const api = webApi({ MoneyAttributeMetadata: { IsBaseCurrency: false } });
    assert.equal((await fetchColumnKind(utils, api.fetcher, "account", "f6b")).isBase, false);
});

test("special characters in names are encoded in the URL", async () => {
    const api = webApi({});
    await fetchColumnKind(host({}), api.fetcher, "account", "c#1");
    assert.match(api.asked[0], /Attributes\(LogicalName='c%231'\)\?/);
});
