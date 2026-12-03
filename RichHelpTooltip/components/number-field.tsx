import * as React from "react";
import { useEffect, useRef, useState } from "react";
import { Input } from "@fluentui/react-components";
import { ColumnValue, FieldConfig, NumberFieldConfig } from "../lib/config";
import { columnPrecision, MoneyPrecision, numberRange, parseNumber } from "../lib/number";
import { ColumnKind } from "../lib/column-kind";
import { isCommitKey } from "../lib/keys";
import { cx, fill } from "../lib/util";
import { HostSync, useDraft } from "./use-draft";
import { useCommitOnce, useFieldProps, useSaveKey } from "./use-field-props";

export interface NumberFieldProps {
    field: FieldConfig;
    number: NumberFieldConfig;
    /** See useNumberMetadata. */
    kind: ColumnKind | null;
    /** False while what the column's PCF metadata lacks is looked up. */
    kindResolved: boolean;
    /** Null until known, and for columns that are not money. */
    currencySymbol: string | null;
    /** Money columns whose decimals follow the currency or the organization. */
    money: MoneyPrecision;
    host: HostSync;
    /** Where the error message is drawn (by App, under the field), for aria-describedby. */
    errorId: string;
    /** The message for text that is not a valid number, or null when there is none. */
    onError: (message: string | null) => void;
    getString: (key: string, fallback: string) => string;
    onCommit: (value: ColumnValue) => void;
}

/**
 * The editor for whole number, decimal, floating point and currency columns.
 *
 * It shows the platform's `formatted` value; money gets the record's currency
 * symbol once it is known. Input is read with the user's own separators and
 * rounded to the column's decimals. It commits on blur, Enter and Ctrl+S, and
 * follows the host as useDraft describes. Text that is not a number, or is out
 * of range, stays in the field with the native message under it and is not
 * written.
 */
export const NumberField = ({
    field,
    number,
    kind,
    kindResolved,
    currencySymbol,
    money,
    host,
    errorId,
    onError,
    getString,
    onCommit,
}: NumberFieldProps): React.ReactElement => {
    const isMoney = kind?.kind === "money";
    const { precision, ready } = columnPrecision(kind, kindResolved, number.precision, number.currencyDigits, money);
    const range = numberRange(kind?.kind, number.min, number.max);
    const rules = { precision, min: range.min, max: range.max };
    const symbol = isMoney ? currencySymbol : null;

    const format = (value: number): string =>
        symbol !== null ? number.formatCurrency(value, precision, symbol) : number.formatNumber(value, precision);
    const display = number.value === null ? "" : symbol !== null ? format(number.value) : number.display;

    const draft = useDraft(display, host);
    const [invalid, setInvalid] = useState(false);
    const send = useCommitOnce(number.value, onCommit);
    // A value left while the column's decimals were unknown, to write once they are.
    const waiting = useRef(false);
    const inputRef = useRef<HTMLInputElement>(null);

    const commit = (): void => {
        if (field.readOnly || !draft.edited.current) {
            waiting.current = false;
            return;
        }
        if (draft.text === display) {
            waiting.current = false;
            setInvalid(false);
            draft.settle(display);
            return;
        }
        if (!ready) {
            waiting.current = true;
            return;
        }
        waiting.current = false;
        const result = parseNumber(draft.text, isMoney ? number.currencyFormat : number.numberFormat, rules, symbol);
        if (!result.ok) {
            // Kept as typed, still the user's to fix: not written, and the
            // host's value does not replace it.
            setInvalid(true);
            return;
        }
        setInvalid(false);
        send(result.value);
        // Until the platform sends back its own formatting.
        draft.settle(result.value === null ? "" : format(result.value));
    };
    const { focused, props } = useFieldProps(field, commit, draft.refresh);
    useSaveKey(inputRef, commit);

    // The decimals are known now: write what the user left meanwhile. Still in
    // the field, the next blur or Enter does it.
    useEffect(() => {
        if (ready && waiting.current && !focused.current) {
            commit();
        }
        // Only when `ready` turns true: `commit` is a new function every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ready, focused]);

    // The native message, with the field's name in front as the form shows it.
    // Money says "amount" and shows the bounds with the currency symbol.
    const bounds = range.min !== null && range.max !== null
        ? fill(
            isMoney
                ? getString("invalid-amount-range", "Enter an amount between {0} and {1}.")
                : getString("invalid-number-range", "Enter a number between {0} and {1}."),
            format(range.min),
            format(range.max),
        )
        : getString("invalid-number", "Enter a number.");
    const message = invalid ? (field.label !== "" ? `${field.label}: ${bounds}` : bounds) : null;
    useEffect(() => {
        onError(message);
    }, [message, onError]);
    // Clear the message when the editor goes away (e.g. the column changes).
    useEffect(() => () => onError(null), [onError]);

    return (
        <Input
            {...props}
            ref={inputRef}
            className={cx("rht-field", field.readOnly && "rht-field-readonly", invalid && "rht-field-invalid")}
            value={draft.text}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? errorId : undefined}
            // A numeric keyboard on phones, with a decimal key when it can have
            // one, or may: decimals are not ruled out until the type is known.
            inputMode={ready && precision === 0 ? "numeric" : "decimal"}
            onChange={(_, data) => draft.type(data.value)}
            onKeyDown={(event) => {
                if (isCommitKey(event)) {
                    commit();
                }
            }}
        />
    );
};
