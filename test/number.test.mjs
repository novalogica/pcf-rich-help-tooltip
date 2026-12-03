import { test } from "node:test";
import assert from "node:assert/strict";
import { lib } from "./support/lib.mjs";

const { columnPrecision, parseNumber } = lib("number");

const PT = { decimalSeparator: ",", groupSeparator: ".", negativeSign: "-" };
const EN = { decimalSeparator: ".", groupSeparator: ",", negativeSign: "-" };
const FR = { decimalSeparator: ",", groupSeparator: " ", negativeSign: "-" };
const TWO = { precision: 2, min: null, max: null };

const value = (text, format, rules = TWO, symbol = null) => {
    const result = parseNumber(text, format, rules, symbol);
    return result.ok ? result.value : "invalid";
};

// What the native decimal field did with "Português (Portugal)" (2026-11-10).
test("pt-PT reads like the native field", () => {
    const cases = [
        ["1.5", 15],
        ["1,5", 1.5],
        ["1.500", 1500],
        ["1.500,25", 1500.25],
        ["1-2", -12],
        ["-12", -12],
        ["12-", -12],
        ["1e3", 1000],
        ["12abc", "invalid"],
    ];
    for (const [text, expected] of cases) {
        assert.equal(value(text, PT), expected, text);
    }
});

test("English mirrors pt-PT with its own separators", () => {
    const cases = [
        ["1,5", 15],
        ["1.5", 1.5],
        ["1,500", 1500],
        ["1,500.25", 1500.25],
        ["1-2", -12],
        ["12-", -12],
        ["1e3", 1000],
        ["1E3", 1000],
        ["12abc", "invalid"],
    ];
    for (const [text, expected] of cases) {
        assert.equal(value(text, EN), expected, text);
    }
});

test("empty is no value; lone signs and separators are not numbers", () => {
    assert.equal(value("", PT), null);
    assert.equal(value("   ", PT), null);
    for (const text of ["-", "--1", ",", ".", "1,2,3", "e3"]) {
        assert.equal(value(text, PT), "invalid", text);
    }
});

test("unknown characters are rejected instead of dropped", () => {
    for (const text of ["12abc34", "12/34", "1+2", "(123", "1(2)3", "EUR 12", "1e3e3"]) {
        assert.equal(value(text, EN), "invalid", text);
    }
});

test("brackets, a leading plus and currency signs are accepted", () => {
    assert.equal(value("(12.50)", EN), -12.5);
    assert.equal(value("+12", EN), 12);
    assert.equal(value("$1,234.50", EN), 1234.5);
    assert.equal(value("€1.234,50", PT), 1234.5);
    assert.equal(value("1.234,50 €", PT), 1234.5);
    assert.equal(value("-€12", PT), -12);
    assert.equal(value("(€12)", PT), -12);
    assert.equal(value("(-12)", PT), "invalid");
});

test("a lettered currency symbol is accepted only when it is the column's", () => {
    assert.equal(value("CHF 12.50", EN, TWO, "CHF"), 12.5);
    assert.equal(value("CHF 12.50", EN), "invalid");
    assert.equal(value("R$ 1.234,50", PT, TWO, "R$"), 1234.5);
});

test("scientific notation, with signs on either part", () => {
    assert.equal(value("2,5E-2", PT), 0.03);
    assert.equal(value("1e+3", EN), 1000);
    assert.equal(value("-1.5e2", EN), -150);
    assert.equal(value("1e-3", EN), 0);
    assert.equal(value("1e999", EN), "invalid");
});

test("rounds on the digits, half away from zero", () => {
    assert.equal(value("1.005", EN), 1.01);
    assert.equal(value("-1.005", EN), -1.01);
    assert.equal(value("0.999", EN), 1);
    assert.equal(value("12.6", EN, { precision: 0, min: null, max: null }), 13);
    assert.equal(value("12,4", PT, { precision: 0, min: null, max: null }), 12);
});

test("min and max are enforced after rounding", () => {
    const rules = { precision: 2, min: -100, max: 100 };
    assert.equal(value("100", EN, rules), 100);
    assert.equal(value("100.004", EN, rules), 100);
    assert.equal(value("100.01", EN, rules), "invalid");
    assert.equal(value("-1e3", EN, rules), "invalid");
});

test("spaces and no-break spaces as group separators", () => {
    assert.equal(value("1 234,5", FR), 1234.5);
    assert.equal(value("1 234,5", FR), 1234.5);
    assert.equal(value("1 234.5", EN), 1234.5);
});

// The column's decimals, and whether the editor may write yet.

test("unknown type and no PCF Precision while loading: not ready, nothing rounded", () => {
    assert.deepEqual(columnPrecision(null, false, null, 2), { precision: 0, ready: false });
});

test("PCF's own Precision is enough to write before the type arrives", () => {
    assert.deepEqual(columnPrecision(null, false, 4, 2), { precision: 4, ready: true });
});

test("the real type decides once known", () => {
    assert.deepEqual(columnPrecision({ kind: "whole", precision: 0 }, true, null, 2), { precision: 0, ready: true });
    assert.deepEqual(columnPrecision({ kind: "decimal", precision: 3 }, true, null, 2), { precision: 3, ready: true });
    assert.deepEqual(columnPrecision({ kind: "decimal", precision: null }, true, null, 2), { precision: 2, ready: true });
    assert.deepEqual(columnPrecision({ kind: "money", precision: null }, true, null, 4), { precision: 4, ready: true });
});

test("a known kind without its decimals waits for them, rather than rounding to 2", () => {
    assert.deepEqual(columnPrecision({ kind: "decimal", precision: null }, false, null, 2), { precision: 2, ready: false });
    assert.equal(columnPrecision({ kind: "decimal", precision: 4 }, false, null, 2).ready, true, "decimals known: no wait");
    assert.equal(columnPrecision({ kind: "decimal", precision: null }, false, 3, 2).ready, true, "the PCF's Precision is enough");
});

test("a type that could not be read at all falls back to whole numbers, as before", () => {
    assert.deepEqual(columnPrecision(null, true, null, 2), { precision: 0, ready: true });
});
