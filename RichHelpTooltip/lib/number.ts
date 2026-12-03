/**
 * Reading numbers the way the user types them, with their own separators from
 * `userSettings.numberFormattingInfo`.
 */
export interface NumberFormat {
    /** e.g. "." or ",". */
    decimalSeparator: string;
    /** e.g. "," or "." or a (narrow) no-break space. */
    groupSeparator: string;
    negativeSign: string;
}

export const DEFAULT_NUMBER_FORMAT: NumberFormat = {
    decimalSeparator: ".",
    groupSeparator: ",",
    negativeSign: "-",
};

export interface NumberRules {
    /** Digits allowed after the decimal separator; 0 for whole numbers. */
    precision: number;
    min: number | null;
    max: number | null;
}

/** The column's decimals, and whether they are known yet. */
export interface ColumnPrecision {
    precision: number;
    /**
     * False while the column's type is still being read from the table
     * metadata and PCF gave no Precision, or while a money column's decimals
     * wait on its currency or the organization: rounding then could drop real
     * decimals ("1.6" on a decimal column saved as 2), so nothing is written.
     */
    ready: boolean;
}

/**
 * A money column's decimals when they do not come from the column itself:
 * its currency's or the organization's pricing decimals (see PrecisionSource).
 */
export interface MoneyPrecision {
    /** Null when not needed, or when it could not be read. */
    precision: number | null;
    /** False while it is still being read. */
    resolved: boolean;
}

/**
 * Decimals from, in order: the currency or organization for money columns
 * that take them from there, the column's real type, PCF's Precision, the
 * user's currency decimals for money; else 2 for decimal and float, 0 for
 * whole numbers, and 0 once the type could not be read at all. Not ready
 * while the decimals are still being looked up, so nothing is rounded to a
 * guess.
 */
export const columnPrecision = (
    kind: { kind: string; precision: number | null } | null,
    kindResolved: boolean,
    pcfPrecision: number | null,
    currencyDigits: number,
    money: MoneyPrecision = { precision: null, resolved: true },
): ColumnPrecision => ({
    precision: money.precision
        ?? kind?.precision
        ?? pcfPrecision
        ?? (kind?.kind === "money" ? currencyDigits : kind !== null && kind.kind !== "whole" ? 2 : 0),
    ready: ((kind?.precision ?? pcfPrecision) !== null || kindResolved) && money.resolved,
});

/**
 * The widest range Dataverse allows for each kind of number column. The
 * column's own MinValue/MaxValue win; these only stand in when the host does
 * not pass them, so they never turn away a value the column accepts.
 */
const DEFAULT_RANGES: Record<string, [number, number]> = {
    whole: [-2147483648, 2147483647],
    decimal: [-100000000000, 100000000000],
    float: [-100000000000, 100000000000],
    money: [-922337203685477, 922337203685477],
};

/** The range a value must be in: the column's, else its kind's; null ends when neither is known. */
export const numberRange = (
    kind: string | null | undefined,
    min: number | null,
    max: number | null,
): { min: number | null; max: number | null } => {
    const fallback = kind ? DEFAULT_RANGES[kind] : undefined;
    return { min: min ?? fallback?.[0] ?? null, max: max ?? fallback?.[1] ?? null };
};

/** Column types the number editor handles, as the manifest names them. */
const NUMBER_TYPES = ["Whole.None", "Decimal", "FP", "Currency"];

/**
 * Whether a column is a number. The metadata decides: text columns carry
 * MaxLength, number columns MinValue/MaxValue. The type is only a fallback,
 * because through a type-group the host has reported it unreliably.
 */
export const isNumberColumn = (type: string | null | undefined, raw: unknown, attributes: unknown): boolean => {
    if (typeof raw === "number") {
        return true;
    }
    const metadata = attributes as { MinValue?: unknown; MaxValue?: unknown; MaxLength?: unknown } | undefined;
    if (typeof metadata?.MaxLength === "number") {
        return false;
    }
    if (typeof metadata?.MinValue === "number" || typeof metadata?.MaxValue === "number") {
        return true;
    }
    return typeof type === "string" && NUMBER_TYPES.indexOf(type) !== -1;
};

const escape = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type ParseResult = { ok: true; value: number | null } | { ok: false };

/**
 * Rounds a decimal given as digit strings, on the digits themselves rather than
 * with floating point, where 1.005 would round down to 1.00.
 */
const roundDigits = (whole: string, fraction: string, precision: number): { whole: string; fraction: string } => {
    if (fraction.length <= precision) {
        return { whole, fraction };
    }
    const roundUp = fraction.charCodeAt(precision) - 48 >= 5;
    let digits = `${whole || "0"}${fraction.slice(0, precision)}`;
    if (roundUp) {
        // Add one to the last kept digit, carrying leftwards: "0.999" → "1.00".
        const chars = digits.split("");
        let i = chars.length - 1;
        while (i >= 0 && chars[i] === "9") {
            chars[i] = "0";
            i--;
        }
        if (i >= 0) {
            chars[i] = String(Number(chars[i]) + 1);
        } else {
            chars.unshift("1");
        }
        digits = chars.join("");
    }
    const cut = digits.length - precision;
    return { whole: digits.slice(0, cut), fraction: digits.slice(cut) };
};

/** Moves the decimal point `exponent` places right (left when negative), on the digits. */
const shiftDigits = (whole: string, fraction: string, exponent: number): { whole: string; fraction: string } => {
    const digits = `${whole}${fraction}`;
    const point = whole.length + exponent;
    if (point <= 0) {
        return { whole: "", fraction: `${"0".repeat(-point)}${digits}` };
    }
    if (point >= digits.length) {
        return { whole: `${digits}${"0".repeat(point - digits.length)}`, fraction: "" };
    }
    return { whole: digits.slice(0, point), fraction: digits.slice(point) };
};

/** Scientific notation at the end, as the native field takes it: "1e3", "2,5E-2". */
const EXPONENT = /e([+\-\u2212]?)(\d{1,3})$/i;

/** Any currency sign: "€", "$", "£"… */
const CURRENCY_SIGNS = /\p{Sc}/gu;

/**
 * Text → number, the way the native field reads it. Empty text is a valid
 * "no value". Group separators and spaces are ignored wherever they are
 * ("1.5" with "." for groups is 15, as natively), a minus anywhere makes it
 * negative ("1-2" and "12-" are -12), and scientific notation is read ("1e3"
 * is 1000). Accounting brackets "(12.50)", a leading "+" and the currency's
 * symbol are accepted; any other character ("12abc", "1+2", "12/34") makes it
 * not a number. More decimals than the column allows are rounded to its
 * precision, half away from zero ("12.6" on a whole number is 13). A value
 * outside min/max is rejected.
 */
export const parseNumber = (
    text: string,
    format: NumberFormat,
    rules: NumberRules,
    /** The money column's symbol, e.g. "CHF" or "R$", which may hold letters. */
    currencySymbol: string | null = null,
): ParseResult => {
    let body = text.trim();
    if (body === "") {
        return { ok: true, value: null };
    }

    const symbol = currencySymbol?.trim() ?? "";
    if (symbol !== "") {
        body = body.split(symbol).join("");
    }
    body = body.replace(CURRENCY_SIGNS, "").trim();

    const bracketed = /^\(.*\)$/.test(body);
    if (bracketed) {
        body = body.slice(1, -1);
    }

    // Before the signs, so the minus of "1e-3" is not taken for the number's.
    let exponent = 0;
    const exponentMatch = EXPONENT.exec(body);
    if (exponentMatch) {
        exponent = Number(exponentMatch[2]) * (exponentMatch[1] === "" || exponentMatch[1] === "+" ? 1 : -1);
        body = body.slice(0, exponentMatch.index);
    }

    const signs = [format.negativeSign, "-", "\u2212"].filter((sign, i, all) => sign !== "" && all.indexOf(sign) === i);
    const signCount = signs.reduce((count, sign) => count + (body.split(sign).length - 1), 0);
    if (signCount > 1 || (signCount === 1 && bracketed)) {
        return { ok: false };
    }
    const negative = signCount === 1 || bracketed;
    for (const sign of signs) {
        body = body.split(sign).join("");
    }
    body = body.trim().replace(/^\+/, "");

    // Group separators and whitespace (including no-break spaces) go wherever
    // they are; anything else that is not a digit or the decimal separator
    // means it is not a number.
    if (format.groupSeparator !== "" && format.groupSeparator !== format.decimalSeparator) {
        body = body.split(format.groupSeparator).join("");
    }
    body = body.replace(/\s/g, "");
    if (new RegExp(`[^0-9${escape(format.decimalSeparator)}]`).test(body)) {
        return { ok: false };
    }

    const parts = body.split(format.decimalSeparator);
    if (parts.length > 2) {
        return { ok: false };
    }
    if (parts[0] === "" && (parts[1] ?? "") === "") {
        return { ok: false };
    }
    const shifted = shiftDigits(parts[0], parts[1] ?? "", exponent);
    const { whole, fraction } = roundDigits(shifted.whole, shifted.fraction, Math.max(0, rules.precision));

    const value = Number(`${negative ? "-" : ""}${whole || "0"}.${fraction || "0"}`);
    if (!isFinite(value)) {
        return { ok: false };
    }
    if ((rules.min !== null && value < rules.min) || (rules.max !== null && value > rules.max)) {
        return { ok: false };
    }
    return { ok: true, value };
};
