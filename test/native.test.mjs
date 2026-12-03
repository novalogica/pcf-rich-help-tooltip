// The control side by side with the native field, as measured in a real form,
// replayed on the real control class (index.ts -> App -> editors) with
// a simulated host: an attribute, OnChange handlers, getOutputs after
// notifyOutputChanged, and updateView. Each test states the native behaviour
// measured in the real form.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, ReactDOM, act, flush, typeInto, keyDown } from "./support/dom.mjs";
import { src } from "./support/lib.mjs";

const { RichHelpTooltip } = src("index");

const NUMBER_FORMAT = {
    numberDecimalSeparator: ",", numberGroupSeparator: ".", currencyDecimalSeparator: ",",
    currencyGroupSeparator: ".", negativeSign: "-", currencyDecimalDigits: 2,
};
const fmt = (v, p) => {
    const [whole, fraction] = Math.abs(v).toFixed(p).split(".");
    return `${v < 0 ? "-" : ""}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}${fraction ? `,${fraction}` : ""}`;
};
const CURRENCIES = {
    eur: { currencysymbol: "€", currencyprecision: 2 },
    jpy: { currencysymbol: "¥", currencyprecision: 0 },
    xts: { currencysymbol: "XTS", currencyprecision: 4 },
};
const webAPI = {
    retrieveRecord: async (entity, id) => entity === "transactioncurrency"
        ? CURRENCIES[id]
        : { _transactioncurrencyid_value: { recjpy: "jpy", recxts: "xts" }[id] ?? "eur" },
    retrieveMultipleRecords: async (entity) => entity === "organization"
        ? { entities: [{ _basecurrencyid_value: "eur", pricingdecimalprecision: 3 }] }
        : { entities: [] },
};

/**
 * A form with one attribute bound to the control.
 * `host.read()` does what the host does after notifyOutputChanged: getOutputs,
 * set the attribute, fire OnChange, then updateView only if `renderOnSame` or
 * the value the control was last given changed (the native field also kept the
 * old text when an OnChange put the value back, see 11.3.1).
 */
const form = ({ attributes, value, record = "reca", label = "C", renderOnSame = false, help = null }) => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const control = new RichHelpTooltip();
    const host = { value, record, onChange: [], changes: 0, notified: 0, lastGiven: undefined };
    control.init(null, () => host.notified++, {});
    const formatted = (v) => {
        if (v === null) return "";
        if (typeof v === "string") return v;
        return attributes.Type === "money" ? `${fmt(v, 2)} €` : fmt(v, attributes.Precision ?? 0);
    };
    const context = () => ({
        parameters: {
            hostColumn: { raw: host.value, formatted: formatted(host.value), type: "Currency", attributes, security: { editable: true, readable: true } },
            transactionCurrency: { raw: [] },
            htmlContent: { raw: help },
        },
        mode: { isControlDisabled: false, label, contextInfo: { entityId: host.record, entityTypeName: "account" } },
        userSettings: { userId: "{U1}", numberFormattingInfo: NUMBER_FORMAT },
        formatting: {
            formatInteger: (v) => fmt(v, 0),
            formatDecimal: (v, p) => fmt(v, p),
            formatCurrency: (v, p, s) => `${fmt(v, p)} ${s}`,
        },
        resources: { getString: (k) => k },
        webAPI,
        utils: { getEntityMetadata: () => Promise.reject(new Error("not in this test")) },
        navigation: { openUrl: () => {} },
    });
    const render = () => {
        host.lastGiven = host.value;
        act(() => { ReactDOM.render(control.updateView(context()), container); });
    };
    host.render = render;
    /** A script or a server refresh: setValue (+ OnChange for a refresh), then the controls redraw. */
    host.setValue = (v, { fireOnChange = false } = {}) => {
        host.value = v;
        if (fireOnChange) {
            host.changes++;
            host.onChange.forEach((handler) => handler());
        }
        render();
    };
    host.read = () => {
        if (host.notified === 0) return;
        host.notified = 0;
        const out = control.getOutputs().hostColumn;
        if (out === host.value) return;
        host.value = out;
        host.changes++;
        host.onChange.forEach((handler) => handler());
        if (renderOnSame || host.value !== host.lastGiven) render();
    };
    const input = () => container.querySelector("input, textarea");
    host.ui = {
        container,
        input,
        focus: () => act(() => { input().focus(); }),
        blur: () => act(() => { input().blur(); }),
        type: (t) => typeInto(input(), t),
        key: (init) => keyDown(input(), init),
        error: () => container.querySelector(".rht-field-error")?.textContent ?? null,
        unmount: () => {
            act(() => { ReactDOM.unmountComponentAtNode(container); });
            container.remove();
        },
    };
    render();
    return host;
};

const DECIMAL = { LogicalName: "nl_decimaltest", Type: "decimal", Precision: 2, MinValue: -100000000000, MaxValue: 100000000000 };
const TEXT = { LogicalName: "description", Format: "Text", MaxLength: 100 };
const EMAIL = { LogicalName: "emailaddress1", Format: "Email", MaxLength: 100 };
const PHONE = { LogicalName: "telephone1", Format: "Phone", MaxLength: 50 };
const MONEY = (extra) => ({ LogicalName: "nl_currencytest", Type: "money", Precision: 2, MinValue: -1e9, MaxValue: 1e9, ...extra });

// A script changes the value while in the field

test("nothing typed, a script sets 3: shows 3,00 and Tab sends nothing", () => {
    const h = form({ attributes: DECIMAL, value: 5 });
    h.ui.focus();
    h.setValue(3);
    assert.equal(h.ui.input().value, "3,00");
    h.ui.blur(); h.read();
    assert.deepEqual([h.value, h.changes], [3, 0]);
    h.ui.unmount();
});

test("99 typed, a script sets 3: keeps 99 and Tab writes 99 once", () => {
    const h = form({ attributes: DECIMAL, value: 5 });
    h.ui.focus(); h.ui.type("99");
    h.setValue(3);
    assert.equal(h.ui.input().value, "99");
    h.ui.blur(); h.read();
    assert.deepEqual([h.value, h.changes, h.ui.input().value], [99, 1, "99,00"]);
    h.ui.unmount();
});

test("text A, a script sets B: shows B and Tab keeps B with no OnChange", () => {
    const h = form({ attributes: TEXT, value: "A" });
    h.ui.focus();
    h.setValue("B");
    assert.equal(h.ui.input().value, "B");
    h.ui.blur(); h.read();
    assert.deepEqual([h.value, h.changes], ["B", 0]);
    h.ui.unmount();
});

test("a server refresh to 3 while focused: shows 3,00 and Tab does not put 5 back", () => {
    const h = form({ attributes: DECIMAL, value: 5 });
    h.ui.focus();
    h.setValue(3, { fireOnChange: true });
    assert.equal(h.ui.input().value, "3,00");
    h.ui.blur(); h.read();
    assert.deepEqual([h.value, h.changes], [3, 1], "only the refresh's OnChange");
    h.ui.unmount();
});

test("paired fields: leaving the PCF without typing does not send the old value again", () => {
    const h = form({ attributes: DECIMAL, value: 5 });
    h.ui.focus();
    h.setValue(99, { fireOnChange: true }); // the native field next to it committed 99
    h.ui.blur(); h.read();
    assert.deepEqual([h.value, h.changes], [99, 1]);
    h.ui.unmount();
});

// An OnChange puts the old value back

for (const renderOnSame of [false, true]) {
    const tag = renderOnSame ? "host redraws" : "host does not redraw";
    test(`500 rejected by an OnChange shows 50,00 on leaving, sent once`, () => {
        const h = form({ attributes: DECIMAL, value: 50, renderOnSame });
        let previous = h.value;
        h.onChange.push(() => { if (h.value > 100) h.value = previous; else previous = h.value; });
        h.ui.focus(); h.ui.type("500");
        h.ui.key({ key: "Enter", keyCode: 13 }); h.read();
        assert.equal(h.value, 50);
        assert.equal(h.ui.input().value, renderOnSame ? "50,00" : "500,00", "focused: like the native");
        h.ui.blur(); h.read();
        assert.equal(h.ui.input().value, "50,00");
        assert.equal(h.changes, 1);
        h.ui.unmount();
    });
}

test("an OnChange that sets 100 shows 100,00", () => {
    const h = form({ attributes: DECIMAL, value: 5, renderOnSame: true });
    h.onChange.push(() => { if (h.value > 100) h.value = 100; });
    h.ui.focus(); h.ui.type("500"); h.ui.blur(); h.read();
    assert.deepEqual([h.value, h.ui.input().value], [100, "100,00"]);
    h.ui.unmount();
});

for (const renderOnSame of [false, true]) {
    const tag = renderOnSame ? "host redraws" : "host does not redraw";
    // Measured in the real form: Tab with 500 runs the OnChange; 500 typed
    // again and Tab does not, and the field then shows 50,00.
    test(`${tag}: 500 rejected, then 500 typed again is not sent again and shows 50,00, like the native`, () => {
        const h = form({ attributes: DECIMAL, value: 50, renderOnSame });
        h.onChange.push(() => { if (h.value > 100) h.value = 50; });
        h.ui.focus(); h.ui.type("500"); h.ui.blur(); h.read();
        assert.deepEqual([h.value, h.changes], [50, 1]);
        h.ui.focus(); h.ui.type("500"); h.ui.blur(); h.read();
        assert.deepEqual([h.value, h.changes], [50, 1], "no second OnChange");
        assert.equal(h.ui.input().value, "50,00");
        h.ui.unmount();
    });
}

test("the same value again before the host has read the first is sent once", () => {
    const h = form({ attributes: DECIMAL, value: 5 });
    h.ui.focus(); h.ui.type("7");
    h.ui.key({ key: "Enter", keyCode: 13 });
    h.ui.type("7");
    h.ui.key({ key: "Enter", keyCode: 13 });
    h.ui.blur(); h.read();
    assert.deepEqual([h.value, h.changes], [7, 1]);
    h.ui.unmount();
});

test("text typed on one record is not carried to the next when the control is reused", () => {
    const h = form({ attributes: DECIMAL, value: 5, record: "reca" });
    h.ui.focus(); h.ui.type("99");
    h.record = "recb";
    h.setValue(7);
    assert.equal(h.ui.input().value, "7,00");
    h.ui.blur(); h.read();
    assert.deepEqual([h.value, h.changes], [7, 0], "nothing written to the new record");
    h.ui.unmount();
});

test("a new record that gets its id on save keeps the text and the focus", () => {
    const h = form({ attributes: TEXT, value: "", record: null });
    h.ui.focus(); h.ui.type("abc");
    h.record = "recn";
    h.render();
    assert.equal(h.ui.input().value, "abc");
    assert.equal(document.activeElement, h.ui.input());
    h.ui.blur(); h.read();
    assert.deepEqual([h.value, h.changes], ["abc", 1]);
    h.ui.unmount();
});

test("an updateView with the old value before the host reads the commit does not flash it", () => {
    const h = form({ attributes: DECIMAL, value: 5 });
    h.ui.focus(); h.ui.type("7"); h.ui.blur();
    h.render(); // still 5: the commit is not read yet
    assert.equal(h.ui.input().value, "7,00");
    h.read();
    assert.deepEqual([h.value, h.ui.input().value], [7, "7,00"]);
    h.ui.unmount();
});

// Not a number

test("an invalid number keeps its text and the native message until corrected", () => {
    const h = form({ attributes: { ...DECIMAL, DisplayName: "decimal test" }, value: 5, label: "decimal test" });
    h.ui.focus(); h.ui.type("12abc"); h.ui.blur(); h.read();
    assert.equal(h.ui.error(), "decimal test: Enter a number between -100.000.000.000,00 and 100.000.000.000,00.");
    assert.deepEqual([h.ui.input().value, h.value, h.changes], ["12abc", 5, 0], "11.1.3: nothing written");
    h.setValue(5); // the form redraws (e.g. another field changed)
    assert.deepEqual([h.ui.input().value, h.ui.error() !== null], ["12abc", true], "the host does not wipe it");
    h.ui.focus(); h.ui.type("100000000001"); h.ui.key({ key: "Enter", keyCode: 13 }); h.read();
    assert.deepEqual([h.ui.input().value, h.value, h.ui.error() !== null], ["100000000001", 5, true], "11.1.6/11.1.7 out of range");
    h.ui.type("7"); h.ui.blur(); h.read();
    assert.deepEqual([h.value, h.ui.input().value, h.ui.error()], [7, "7,00", null], "11.1.5 corrected");
    h.ui.unmount();
});

test("an invalid amount uses the native money text and the currency symbol", async () => {
    const h = form({ attributes: MONEY({ PrecisionSource: 2, DisplayName: "currency test" }), value: 10, label: "currency test" });
    await flush();
    h.ui.focus(); h.ui.type("12abc"); h.ui.blur(); h.read();
    assert.equal(h.ui.error(), "currency test: Enter an amount between -1.000.000.000,00 € and 1.000.000.000,00 €.");
    assert.equal(h.changes, 0);
    h.ui.unmount();
});

// Ctrl+S without leaving the field

test("Ctrl+S inside the field writes before the save, and leaving after does not write again", () => {
    const h = form({ attributes: DECIMAL, value: 5 });
    h.ui.focus(); h.ui.type("7");
    h.ui.key({ key: "s", ctrlKey: true }); h.read();
    assert.deepEqual([h.value, document.activeElement === h.ui.input()], [7, true]);
    h.ui.blur(); h.read();
    assert.equal(h.changes, 1);
    h.ui.unmount();
});

test("Ctrl+S with 12abc writes nothing, shows the error and keeps the text", () => {
    const h = form({ attributes: DECIMAL, value: 5 });
    h.ui.focus(); h.ui.type("12abc");
    h.ui.key({ key: "s", ctrlKey: true }); h.read();
    assert.deepEqual([h.value, h.ui.error() !== null, h.ui.input().value], [5, true, "12abc"]);
    h.ui.unmount();
});

test("Ctrl+S in a text field writes what is typed", () => {
    const h = form({ attributes: TEXT, value: "A" });
    h.ui.focus(); h.ui.type("AB");
    h.ui.key({ key: "S", ctrlKey: true }); h.read();
    assert.equal(h.value, "AB");
    h.ui.unmount();
});

// Currency decimals

const typed = async (attributes, record, text = "12,3456") => {
    const h = form({ attributes, value: 10, record });
    await flush();
    const loaded = h.ui.input().value;
    h.ui.focus(); h.ui.type(text); h.ui.blur(); h.read();
    const result = [h.value, h.ui.input().value];
    h.ui.unmount();
    return { loaded, result };
};

test("currency precision on a JPY record writes 12 and shows 12 ¥", async () => {
    const { loaded, result } = await typed(MONEY({ PrecisionSource: 2 }), "recjpy");
    assert.equal(loaded, "10 ¥");
    assert.deepEqual(result, [12, "12 ¥"]);
});

test("pricing precision (3 here) writes 12,346", async () => {
    assert.deepEqual((await typed(MONEY({ PrecisionSource: 1 }), "recjpy")).result, [12.346, "12,346 ¥"]);
});

test("a fixed precision of 4 writes 12,3456", async () => {
    assert.deepEqual((await typed(MONEY({ PrecisionSource: 0, Precision: 4 }), "recjpy")).result, [12.3456, "12,3456 ¥"]);
});

test("a currency with 4 decimals writes 12,3456", async () => {
    assert.deepEqual((await typed(MONEY({ PrecisionSource: 2 }), "recxts")).result, [12.3456, "12,3456 XTS"]);
});

test("a (Base) column on a JPY record shows the base currency, 30,00 €", async () => {
    const h = form({ attributes: MONEY({ LogicalName: "revenue_base", PrecisionSource: 2 }), value: 30, record: "recjpy" });
    await flush();
    assert.equal(h.ui.input().value, "30,00 €");
    h.ui.unmount();
});

test("with no PrecisionSource anywhere, the column's Precision stands as before", async () => {
    assert.equal((await typed(MONEY({}), "recjpy")).result[0], 12.35);
});

// Action buttons and the help button's name

test("email button disabled while invalid; native names", () => {
    const h = form({ attributes: EMAIL, value: "abc", label: "Email", help: "<p>Help</p>" });
    const action = () => h.ui.container.querySelector(".rht-field-action");
    assert.deepEqual([action().getAttribute("aria-disabled"), action().hasAttribute("href")], ["true", false]);
    h.setValue("ana@example.pt");
    assert.deepEqual([action().getAttribute("aria-disabled"), action().getAttribute("href")], [null, "mailto:ana@example.pt"]);
    assert.equal(action().getAttribute("aria-label"), "Send new email to provided address");
    assert.equal(h.ui.container.querySelector(".rht-trigger")?.getAttribute("aria-label"), "Help: Email");
    h.ui.unmount();
});

test("the phone button's name includes the number", () => {
    const h = form({ attributes: PHONE, value: "219161126" });
    assert.equal(h.ui.container.querySelector(".rht-field-action").getAttribute("aria-label"), "Call phone number 219161126");
    h.ui.unmount();
});
