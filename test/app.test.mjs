// The whole App in jsdom: the currency per record, money that does not wait on
// what it does not need, a (Base) column known by its metadata, the column type
// arriving late, and what the browser paints first after the host updates the
// control.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, act, flush, mount, typeInto, keyDown } from "./support/dom.mjs";
import { src } from "./support/lib.mjs";

const { App } = src("App");

const NUMBER_FORMAT = {
    numberDecimalSeparator: ",", numberGroupSeparator: ".", currencyDecimalSeparator: ",",
    currencyGroupSeparator: ".", negativeSign: "-", currencyDecimalDigits: 2,
};
const SYMBOLS = { eur: "€", usd: "$", jpy: "¥", gbp: "£", jod: "JD" };
const CURRENCY_OF = { reca: "eur", recb: "usd", recc: "jpy", recd: "gbp", rece: "jod" };
// The organization: base currency GBP, two pricing decimals.
const ORGANIZATION = { entities: [{ _basecurrencyid_value: "gbp", pricingdecimalprecision: 2 }] };

const deferred = () => {
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    return { promise, resolve };
};

/**
 * Web API whose record reads wait until the test opens that record's gate (or
 * answer at once). `organization` replaces the organization's answer.
 */
const webApi = ({ gated = false, organization = null } = {}) => {
    const gates = {};
    const gate = (id) => (gates[id] = gates[id] || deferred());
    return {
        gate,
        retrieveRecord: async (entity, id) => {
            if (entity === "transactioncurrency") return { currencysymbol: SYMBOLS[id], currencyprecision: id === "jod" ? 3 : 2 };
            if (gated) await gate(id).promise;
            return { _transactioncurrencyid_value: CURRENCY_OF[id] };
        },
        retrieveMultipleRecords: async (entity) =>
            entity === "organization" ? organization ?? ORGANIZATION : { entities: [] },
    };
};

const NEVER = { getEntityMetadata: () => new Promise(() => {}) };

const context = (api, hostColumn, recordId = "reca", utils = NEVER) => ({
    parameters: {
        hostColumn: { security: { editable: true, readable: true }, ...hostColumn },
        transactionCurrency: { raw: [] },
    },
    mode: { isControlDisabled: false, label: "C", contextInfo: { entityId: recordId, entityTypeName: "account" } },
    userSettings: { userId: "{U1}", numberFormattingInfo: NUMBER_FORMAT },
    formatting: {
        formatInteger: (v) => String(v),
        formatDecimal: (v, p) => v.toFixed(p).replace(".", ","),
        formatCurrency: (v, p, s) => `${s}${v.toFixed(p).replace(".", ",")}`,
    },
    resources: { getString: (k) => k },
    webAPI: api,
    utils,
    navigation: { openUrl: () => {} },
});

const MONEY = { LogicalName: "nl_m", Type: "money", Precision: 2, MinValue: -1e6, MaxValue: 1e6, DisplayName: "M" };
const DECIMAL = { LogicalName: "nl_d", Type: "decimal", Precision: 2, MinValue: -1e6, MaxValue: 1e6, DisplayName: "D" };
const TEXT = { LogicalName: "nl_t", Format: "Text", MaxLength: 100, DisplayName: "T" };

const money = (api, raw, record) =>
    context(api, { raw, formatted: raw.toFixed(2).replace(".", ","), type: "Currency", attributes: MONEY }, record);
const decimal = (api, raw) =>
    context(api, { raw, formatted: raw === null ? "" : raw.toFixed(2).replace(".", ","), type: "Decimal", attributes: DECIMAL });
const text = (api, raw) => context(api, { raw, formatted: raw, type: "SingleLine.Text", attributes: TEXT });

/** The App mounted like the host does it, with the values it commits. */
const app = () => {
    const m = mount();
    const sent = [];
    const element = (c) => React.createElement(App, { hostTick: 0, outputPending: () => false, context: c, onCommit: (v) => sent.push(v) });
    return {
        ...m, sent,
        render: (c) => m.render(element(c)),
        /** No act: what is in the DOM right after is the first painted frame. */
        renderRaw: (c) => m.renderRaw(element(c)),
        focus: () => act(() => { m.input().focus(); }),
        blur: () => act(() => { m.input().blur(); }),
        type: (t) => typeInto(m.input(), t),
        error: () => m.container.querySelector(".rht-field-error"),
    };
};

// First in the file: the organization is kept for the session once it answers.
test("money on its currency's decimals does not wait for the organization", async () => {
    const api = webApi({ organization: new Promise(() => {}) });
    const a = app();
    const attributes = { ...MONEY, LogicalName: "nl_f3", PrecisionSource: 2, IsBaseCurrency: false };
    a.render(context(api, { raw: 1, formatted: "1,00", type: "Currency", attributes }, "rece"));
    await flush();
    a.focus(); a.type("1,2346"); a.blur();
    assert.deepEqual(a.sent, [1.235], "written, with the currency's three decimals");
    a.unmount();
});

test("a column the metadata calls (Base) shows the base currency, whatever its name", async () => {
    const api = webApi();
    const a = app();
    const table = { AttributeType: 8, Precision: 2, PrecisionSource: 2, IsBaseCurrency: true };
    const utils = { getEntityMetadata: async () => ({ Attributes: { get: () => table } }) };
    const attributes = { ...MONEY, LogicalName: "nl_f6", PrecisionSource: 2 };
    a.render(context(api, { raw: 10, formatted: "10,00", type: "Currency", attributes }, "reca", utils));
    await flush();
    assert.equal(a.input().value, "£10,00", "the base currency (GBP), not the record's (EUR)");
    a.unmount();
});

test("each record shows its own currency symbol, never the previous one's", async () => {
    const api = webApi({ gated: true });
    const a = app();
    a.render(money(api, 12.5, "reca"));
    assert.equal(a.input().value, "12,50", "record A loading: no symbol yet");
    api.gate("reca").resolve();
    await flush();
    assert.equal(a.input().value, "€12,50");

    a.render(money(api, 12.5, "recb"));
    await flush();
    assert.equal(a.input().value, "12,50", "record B loading: not A's euro");
    api.gate("recb").resolve();
    await flush();
    assert.equal(a.input().value, "$12,50");

    a.render(money(api, 12.5, "recc"));
    await flush();
    a.render(money(api, 12.5, "recd"));
    api.gate("recd").resolve();
    await flush();
    assert.equal(a.input().value, "£12,50");
    api.gate("recc").resolve(); // the previous record's late answer
    await flush();
    assert.equal(a.input().value, "£12,50", "C's late answer does not replace D");
    a.unmount();
});

test("with no column type and metadata that never answers, nothing is written", () => {
    const a = app();
    const noType = { LogicalName: "nl_x", MinValue: -1e6, MaxValue: 1e6, DisplayName: "X" };
    a.render(context(webApi(), { raw: null, formatted: "", type: "Currency", attributes: noType }));
    a.focus(); a.type("1,6"); a.blur();
    assert.deepEqual(a.sent, []);
    assert.equal(a.input().getAttribute("inputmode"), "decimal", "a decimal keyboard while it loads");
    a.unmount();
});

test("changing record EUR -> USD -> EUR never paints the other symbol", async () => {
    const api = webApi();
    const a = app();
    a.render(money(api, 10, "reca"));
    await flush();
    assert.equal(a.input().value, "€10,00");
    a.renderRaw(money(api, 10, "recb"));
    assert.equal(a.input().value, "10,00", "first frame on USD: no €");
    await flush();
    assert.equal(a.input().value, "$10,00");
    a.renderRaw(money(api, 10, "reca"));
    assert.equal(a.input().value.includes("$"), false, "first frame back on EUR: no $");
    await flush();
    assert.equal(a.input().value, "€10,00");
    assert.deepEqual(a.sent, []);
    a.unmount();
});

test("a decimal set from outside shows in the first frame; typing is never overwritten", async () => {
    const api = webApi();
    const a = app();
    a.render(decimal(api, 12.5));
    assert.equal(a.input().value, "12,50");
    a.renderRaw(decimal(api, 20));
    assert.equal(a.input().value, "20,00");
    a.renderRaw(decimal(api, null));
    assert.equal(a.input().value, "");
    await flush();

    a.render(decimal(api, 20));
    a.focus(); a.type("99");
    a.renderRaw(decimal(api, 30));
    assert.equal(a.input().value, "99", "focused: the outside change does not wipe what is typed");
    await flush();
    assert.equal(a.input().value, "99");
    a.blur();
    assert.deepEqual(a.sent, [99]);
    a.render(decimal(api, 99));
    await flush();
    assert.equal(a.input().value, "99,00");

    a.focus(); a.type("5");
    keyDown(a.input(), { key: "Enter", keyCode: 13 });
    a.blur();
    assert.deepEqual(a.sent, [99, 5], "Enter + blur writes once");
    a.unmount();
});

test("an invalid number stays in the field with the native message under it", () => {
    const api = webApi();
    const a = app();
    a.render(decimal(api, 5));
    a.focus(); a.type("12abc"); a.blur();
    assert.equal(a.input().value, "12abc");
    assert.deepEqual(a.sent, []);
    const error = a.error();
    assert.equal(error && error.textContent, "C: Enter a number between -1000000,00 and 1000000,00.");
    assert.equal(error.querySelector(".rht-error-icon") !== null, true, "with the error icon");
    assert.equal(a.input().getAttribute("aria-invalid"), "true");
    assert.equal(a.input().getAttribute("aria-describedby"), error.id);

    a.focus(); a.type("7"); a.blur();
    assert.deepEqual(a.sent, [7]);
    assert.equal(a.error(), null, "corrected: the message goes");
    a.unmount();
});

test("text set from outside shows in the first frame; typing the old text back writes it again", async () => {
    const api = webApi();
    const a = app();
    a.render(text(api, "a"));
    a.renderRaw(text(api, "b"));
    assert.equal(a.input().value, "b");
    await flush();

    a.focus(); a.type("written");
    a.renderRaw(text(api, "c"));
    await flush();
    assert.equal(a.input().value, "written", "focused: the outside change does not wipe what is typed");
    a.blur();
    assert.deepEqual(a.sent, ["written"]);
    a.render(text(api, "written"));
    await flush();

    a.render(text(api, "a")); // a script puts "a" back
    await flush();
    assert.equal(a.input().value, "a");
    a.focus(); a.type("written"); a.blur();
    assert.deepEqual(a.sent, ["written", "written"]);
    a.unmount();
});
