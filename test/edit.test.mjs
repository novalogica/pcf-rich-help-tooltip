import { test } from "node:test";
import assert from "node:assert/strict";
import { lib } from "./support/lib.mjs";

const { columnPrecision, numberRange } = lib("number");
const { kindFromAttribute, fetchColumnKind } = lib("column-kind");

/** A money column as its PCF metadata gives it: the kind, not where its decimals come from. */
const MONEY_HINT = { kind: "money", precision: 2, precisionSource: null, isBase: null };
const { isActionEnabled } = lib("text-format");
const { isSaveKey } = lib("keys");
const { fill } = lib("util");
const { OutputBuffer } = lib("output");

test("a money column's currency or pricing decimals win over its Precision", () => {
    const money = { kind: "money", precision: 2 };
    assert.deepEqual(columnPrecision(money, true, 2, 2, { precision: 0, resolved: true }), { precision: 0, ready: true });
    assert.deepEqual(columnPrecision(money, true, 2, 2, { precision: 4, resolved: true }), { precision: 4, ready: true });
});

test("nothing is written while those decimals are being read", () => {
    const money = { kind: "money", precision: 2 };
    assert.equal(columnPrecision(money, true, 2, 2, { precision: null, resolved: false }).ready, false);
});

test("when they cannot be read, the column's Precision stands, as before", () => {
    const money = { kind: "money", precision: 2 };
    assert.deepEqual(columnPrecision(money, true, 2, 2, { precision: null, resolved: true }), { precision: 2, ready: true });
});

test("the column's range wins; else the widest Dataverse allows for its kind", () => {
    assert.deepEqual(numberRange("decimal", 0, 10), { min: 0, max: 10 });
    assert.deepEqual(numberRange("decimal", null, null), { min: -100000000000, max: 100000000000 });
    assert.deepEqual(numberRange("whole", null, 5), { min: -2147483648, max: 5 });
    assert.deepEqual(numberRange(null, null, null), { min: null, max: null });
});

test("a money column's metadata says where its decimals come from and if it is a (Base) one", () => {
    assert.deepEqual(
        kindFromAttribute({ Type: "money", Precision: 2, PrecisionSource: 2, IsBaseCurrency: false }),
        { kind: "money", precision: 2, precisionSource: 2, isBase: false },
    );
    assert.deepEqual(
        kindFromAttribute({ attributeDescriptor: { AttributeType: 8, Precision: 4, PrecisionSource: 0 } }),
        { kind: "money", precision: 4, precisionSource: 0, isBase: null },
    );
    // Other kinds carry no money details.
    assert.deepEqual(kindFromAttribute({ Type: "decimal", Precision: 3 }), { kind: "decimal", precision: 3 });
});

test("money details from the table metadata, else the Web API", async () => {
    const utils = (attribute) => ({
        getEntityMetadata: async () => ({ Attributes: { get: () => attribute } }),
    });
    const fromTable = await fetchColumnKind(utils({ PrecisionSource: 1, IsBaseCurrency: false }), null, "account", "a1", MONEY_HINT);
    assert.deepEqual(fromTable, { ...MONEY_HINT, precisionSource: 1, isBase: false });

    let asked = "";
    const fetcher = async (url) => {
        asked = url;
        return { ok: true, json: async () => ({ PrecisionSource: 2, IsBaseCurrency: true }) };
    };
    const fromApi = await fetchColumnKind(utils({}), fetcher, "account", "a2_base", MONEY_HINT);
    assert.deepEqual(fromApi, { ...MONEY_HINT, precisionSource: 2, isBase: true });
    assert.match(asked, /MoneyAttributeMetadata\?\$select=PrecisionSource,IsBaseCurrency$/);

    const failing = { getEntityMetadata: () => { throw new Error("no Utility"); } };
    const none = await fetchColumnKind(failing, async () => ({ ok: false }), "account", "a3", MONEY_HINT);
    assert.deepEqual(none, MONEY_HINT);
});

test("the email button is disabled while the address is not valid", () => {
    assert.equal(isActionEnabled("abc", "email"), false);
    assert.equal(isActionEnabled("a@b", "email"), false);
    assert.equal(isActionEnabled(" ana@example.pt ", "email"), true);
    // Phone and URL buttons are never disabled.
    assert.equal(isActionEnabled("abc", "phone"), true);
    assert.equal(isActionEnabled("abc", "url"), true);
});

test("Ctrl+S and Cmd+S save; plain S, Ctrl+Alt+S and other keys do not", () => {
    assert.equal(isSaveKey({ key: "s", ctrlKey: true }), true);
    assert.equal(isSaveKey({ key: "S", ctrlKey: true }), true);
    assert.equal(isSaveKey({ key: "s", metaKey: true }), true);
    assert.equal(isSaveKey({ key: "s" }), false);
    assert.equal(isSaveKey({ key: "s", ctrlKey: true, altKey: true }), false);
    assert.equal(isSaveKey({ key: "Enter", ctrlKey: true }), false);
});

test("templates are filled; a missing value leaves its placeholder", () => {
    assert.equal(fill("Help: {0}", "Name"), "Help: Name");
    assert.equal(fill("Between {0} and {1}.", "1", "2"), "Between 1 and 2.");
    assert.equal(fill("Call", "123"), "Call");
    assert.equal(fill("{1}", "a"), "{1}");
});

test("the buffer says when it took the host's value, and when a commit is unread", () => {
    const output = new OutputBuffer(5);
    assert.equal(output.receive(5), true);
    output.commit(500);
    assert.equal(output.isPending, true);
    assert.equal(output.receive(5), false, "an old value while the commit is unread is not taken");
    assert.equal(output.read(), 500);
    assert.equal(output.isPending, false);
    // An OnChange put the old value back: taken, even though it is the same as before.
    assert.equal(output.receive(5), true);
    assert.equal(output.read(), 5);
});

test("a host that never answers the metadata does not hold money writes forever", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const hanging = { getEntityMetadata: () => new Promise(() => {}) };
    const result = fetchColumnKind(hanging, null, "account", "hangs", MONEY_HINT);
    await Promise.resolve();
    t.mock.timers.tick(5000);
    assert.deepEqual(await result, MONEY_HINT);
});

test("the Web API fallback also gives up after five seconds", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let started;
    const requested = new Promise((resolve) => { started = resolve; });
    const result = fetchColumnKind(
        { getEntityMetadata: async () => ({}) },
        () => { started(); return new Promise(() => {}); },
        "account", "hanging_api", MONEY_HINT,
    );
    await requested;
    t.mock.timers.tick(5000);
    assert.deepEqual(await result, MONEY_HINT);
});

test("reading the metadata response cannot extend the five-second deadline", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let started;
    const reading = new Promise((resolve) => { started = resolve; });
    const result = fetchColumnKind(
        { getEntityMetadata: async () => ({}) },
        async () => ({ ok: true, json: () => { started(); return new Promise(() => {}); } }),
        "account", "hanging_json", MONEY_HINT,
    );
    await reading;
    t.mock.timers.tick(5000);
    assert.deepEqual(await result, MONEY_HINT);
});
