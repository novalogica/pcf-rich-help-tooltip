// The editors on their own (NumberField, HelpField) and the PCF class's output
// buffer, in jsdom.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, act, mount, typeInto, keyDown, require } from "./support/dom.mjs";
import { src } from "./support/lib.mjs";

const { FluentProvider, webLightTheme } = require("@fluentui/react-components");
const { NumberField } = src("components/number-field");
const { HelpField } = src("components/help-field");
const { RichHelpTooltip } = src("index");

const PT = { decimalSeparator: ",", groupSeparator: ".", negativeSign: "-" };
const FIELD = {
    value: "", multiline: false, rows: 1, autoGrow: false, placeholder: "---", focusPlaceholder: null,
    maxLength: undefined, readOnly: false, required: false, label: "Test", textFormat: "text",
};
const HOST = { tick: 0, pending: () => false };
const DECIMAL = { kind: { kind: "decimal", precision: 2 }, kindResolved: true };

const numberConfig = (value, extra = {}) => ({
    value, display: value === null ? "" : String(value).replace(".", ","), entityName: "account", columnName: "nl_x",
    kindHint: null, precision: null, min: null, max: null, numberFormat: PT, currencyFormat: PT, currencyDigits: 2,
    currencyId: null, formatNumber: (v, p) => v.toFixed(p).replace(".", ","), formatCurrency: (v, p, s) => `${s}${v.toFixed(p)}`,
    ...extra,
});

/** A mounted editor inside a FluentProvider, with the values it sent. */
const editor = () => {
    const m = mount();
    const sent = [];
    const show = (element) => m.render(React.createElement(FluentProvider, { theme: webLightTheme }, element));
    const number = (config, props = {}) => show(React.createElement(NumberField, {
        field: { ...FIELD, number: config }, number: config, kind: null, kindResolved: false,
        currencySymbol: null, money: { precision: null, resolved: true }, host: HOST,
        errorId: "rht-error", onError: () => {}, getString: (_k, f) => f, onCommit: (v) => sent.push(v), ...props,
    }));
    const text = (field) => show(React.createElement(HelpField, {
        host: HOST, field: { ...FIELD, number: null, ...field }, onCommit: (v) => sent.push(v), getString: (_k, f) => f,
    }));
    return {
        sent, number, text, input: m.input, unmount: m.unmount,
        focus: () => act(() => { m.input().focus(); }),
        blur: () => act(() => { m.input().blur(); }),
        type: (t) => typeInto(m.input(), t),
        key: (init) => keyDown(m.input(), init),
    };
};

test("while the column type loads, nothing is written and the text stays", () => {
    const e = editor();
    const config = numberConfig(null);
    e.number(config);
    e.focus(); e.type("1,6"); e.blur();
    assert.deepEqual(e.sent, []);
    assert.equal(e.input().value, "1,6");
    e.number(config, DECIMAL);
    assert.deepEqual(e.sent, [1.6], "the metadata arrives (decimal): 1.6 is written, not 2");
    e.unmount();
});

test("metadata arriving while focused waits for the next blur", () => {
    const e = editor();
    const config = numberConfig(null);
    e.number(config);
    e.focus(); e.type("1,6");
    e.number(config, DECIMAL);
    assert.deepEqual(e.sent, []);
    e.blur();
    assert.deepEqual(e.sent, [1.6]);
    e.unmount();
});

test("a whole-number column rounds the waiting value", () => {
    const e = editor();
    const config = numberConfig(null);
    e.number(config);
    e.focus(); e.type("1,6"); e.blur();
    e.number(config, { kind: { kind: "whole", precision: 0 }, kindResolved: true });
    assert.deepEqual(e.sent, [2]);
    e.unmount();
});

test("with the PCF's Precision there is no wait for the metadata", () => {
    const e = editor();
    e.number(numberConfig(null, { precision: 2 }));
    e.focus(); e.type("1,6"); e.blur();
    assert.deepEqual(e.sent, [1.6]);
    e.unmount();
});

test("Enter that ends an IME composition does not write a number", () => {
    const e = editor();
    e.number(numberConfig(null), DECIMAL);
    e.focus(); e.type("5");
    e.key({ key: "Enter", keyCode: 13, isComposing: true });
    assert.deepEqual(e.sent, []);
    e.key({ key: "Enter", keyCode: 229 });
    assert.deepEqual(e.sent, [], "keyCode 229 (Safari) is composition too");
    e.key({ key: "Enter", keyCode: 13 });
    assert.deepEqual(e.sent, [5]);
    e.blur();
    assert.deepEqual(e.sent, [5], "Enter then blur writes once");
    e.unmount();
});

test("Enter that ends an IME composition does not write text", () => {
    const e = editor();
    e.text({});
    e.focus(); e.type("café");
    e.key({ key: "Enter", keyCode: 13, isComposing: true });
    assert.deepEqual(e.sent, []);
    e.key({ key: "Enter", keyCode: 13 });
    assert.deepEqual(e.sent, ["café"]);
    e.unmount();
});

test("a read-only URL is not normalised on focus and blur", () => {
    const e = editor();
    e.text({ textFormat: "url", value: "site.pt", readOnly: true });
    e.focus(); e.blur();
    assert.deepEqual(e.sent, []);
    e.unmount();
});

test("an editable URL gets https:// on blur, like the native field", () => {
    const e = editor();
    e.text({ textFormat: "url", value: "site.pt" });
    e.focus(); e.blur();
    assert.deepEqual(e.sent, ["https://site.pt"]);
    e.unmount();
});

test("1 -> 2 -> (a rule puts 1 back) -> 2 writes 2 both times", () => {
    const e = editor();
    e.number(numberConfig(1), DECIMAL);
    e.focus(); e.type("2"); e.blur();
    e.number(numberConfig(2), DECIMAL); // the host confirms 2
    e.number(numberConfig(1), DECIMAL); // a rule puts 1 back
    e.focus(); e.type("2"); e.blur();
    assert.deepEqual(e.sent, [2, 2]);
    e.unmount();
});

test("getOutputs gives the commit despite an old updateView, then the host leads again", () => {
    const control = new RichHelpTooltip();
    let notified = 0;
    control.init(null, () => notified++, {});
    const context = (raw) => ({ parameters: { hostColumn: { raw } } });
    const element = control.updateView(context("A"));
    element.props.onCommit("B");
    control.updateView(context("A")); // an old updateView in between
    assert.equal(control.getOutputs().hostColumn, "B");
    control.updateView(context("A")); // a business rule puts A back after the read
    assert.equal(control.getOutputs().hostColumn, "A");
    assert.equal(notified, 1);
});
