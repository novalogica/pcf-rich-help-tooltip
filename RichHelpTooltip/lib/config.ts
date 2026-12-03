import { IInputs } from "../generated/ManifestTypes";
import { isAllowedLinkUrl, normalizeLinkUrl, prepareHelpHtml } from "./sanitize";
import {
    clampRows,
    EMPTY_VALUE_PLACEHOLDER,
    FieldLayout,
    isRequiredLevel,
    resolveMultiline,
} from "./field";
import { DEFAULT_NUMBER_FORMAT, isNumberColumn, NumberFormat } from "./number";
import { cleanId, currentEntityName } from "./host";
import { ColumnKind, kindFromAttribute } from "./column-kind";
import { TextFormat, textFormatOf } from "./text-format";
import { clampInt, fill, text } from "./util";

export type IconName = "info" | "question" | "lightbulb" | "warning" | "book";
export type IconClickAction = "popover" | "url";
export type OpenOn = "click" | "hover";

/** What goes back to the bound column: text, a number, or nothing. */
export type ColumnValue = string | number | null;

const DEFAULT_MAX_WIDTH = 360;
const MIN_MAX_WIDTH = 160;
const MAX_MAX_WIDTH = 900;

export interface HelpConfig {
    /** Already sanitized: safe to hand to dangerouslySetInnerHTML. */
    html: string;
    /** The sanitized HTML has text or an image to show. */
    hasContent: boolean;
    /** The images in it, loaded with the form so the popover opens at its full height. */
    images: string[];
    title: string | null;
    icon: IconName;
    clickAction: IconClickAction;
    openOn: OpenOn;
    learnMoreUrl: string | null;
    learnMoreLabel: string;
    maxWidth: number;
    accessibleLabel: string;
    field: FieldConfig;
}

export interface FieldConfig {
    /** Text columns: current value, "" when empty. */
    value: string;
    /** Set for number columns, which get a number editor instead of a text one. */
    number: NumberFieldConfig | null;
    multiline: boolean;
    rows: number;
    /** Multi-line only: grow with the text, with `rows` as the minimum. */
    autoGrow: boolean;
    placeholder: string;
    /**
     * Shown instead of `placeholder` while the empty editor has focus, like
     * the native "Provide a number". Null when there is none for this kind of
     * column, or when the maker configured their own placeholder.
     */
    focusPlaceholder: string | null;
    maxLength: number | undefined;
    /** Read-only because of form config, field security or a disabled control. */
    readOnly: boolean;
    required: boolean;
    /**
     * The form's label. The platform draws it, but it is not associated with our
     * input, so it is also used as the editor's accessible name.
     */
    label: string;
    /** Single-line text formatted as email, phone or URL gets an action button. */
    textFormat: TextFormat;
}

export interface NumberFieldConfig {
    value: number | null;
    /** The value as the form formats it (the platform's `formatted`). */
    display: string;
    /** To look up what `kindHint` lacks (lib/column-kind). */
    entityName: string | null;
    columnName: string | null;
    /**
     * The kind read straight from the column's PCF metadata (its real `Type`),
     * when recognised. What it lacks is looked up; what it has stands.
     */
    kindHint: ColumnKind | null;
    /** From the PCF metadata when it has it (decimal and float columns do). */
    precision: number | null;
    min: number | null;
    max: number | null;
    numberFormat: NumberFormat;
    currencyFormat: NumberFormat;
    /** The user's default number of decimals for money. */
    currencyDigits: number;
    /**
     * The currency picked on the form, when `transactionCurrency` is bound to
     * it; null when unbound or empty, and the saved record's is used instead.
     */
    currencyId: string | null;
    /** Formats a value just typed, until the platform sends its own display. */
    formatNumber: (value: number, precision: number) => string;
    /** The user's currency pattern with the given symbol ("€1,234.50"). */
    formatCurrency: (value: number, precision: number, symbol: string) => string;
}

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.indexOf(value as T) === -1 ? fallback : (value as T);

const clampWidth = (value: number | null | undefined): number =>
    clampInt(value, MIN_MAX_WIDTH, MAX_MAX_WIDTH, DEFAULT_MAX_WIDTH);

/**
 * A localized string, or the fallback. The host returns the key itself for a
 * string it does not have (e.g. a new one while it still caches an older
 * resx), and that must never reach the user.
 */
export const resource = (context: ComponentFramework.Context<IInputs>, key: string, fallback: string): string => {
    try {
        const value = text(context.resources.getString(key));
        return value === null || value === key ? fallback : value;
    } catch {
        return fallback;
    }
};

/** The parts of the field config that do not depend on the column type. */
const readSharedFieldConfig = (
    context: ComponentFramework.Context<IInputs>,
): Pick<FieldConfig, "placeholder" | "readOnly" | "required" | "label"> => {
    const column = context.parameters.hostColumn;
    const attributes = column?.attributes;
    return {
        // An empty field shows the same "---" the platform draws in the native
        // fields around it, unless the maker configured a placeholder.
        placeholder: text(context.parameters.fieldPlaceholder?.raw)
            ?? resource(context, "empty-value-placeholder", EMPTY_VALUE_PLACEHOLDER),
        readOnly: context.mode.isControlDisabled || column?.security?.editable === false,
        required: isRequiredLevel(attributes?.RequiredLevel),
        // context.mode.label is the supported way to read the label the maker
        // configured on the form, so the control stays reusable on any column.
        label: text(context.mode.label) ?? text(attributes?.DisplayName) ?? "",
    };
};

type StringMetadata = ComponentFramework.PropertyHelper.FieldPropertyMetadata.StringMetadata;
type DecimalNumberMetadata = ComponentFramework.PropertyHelper.FieldPropertyMetadata.DecimalNumberMetadata;

/** Bound to anything but a currency lookup, it is ignored. */
const formCurrencyId = (context: ComponentFramework.Context<IInputs>): string | null => {
    const selected = context.parameters.transactionCurrency?.raw?.[0];
    return selected?.entityType === "transactioncurrency" ? cleanId(selected.id) : null;
};

const readNumberFieldConfig = (context: ComponentFramework.Context<IInputs>, raw: unknown): NumberFieldConfig => {
    const column = context.parameters.hostColumn;
    // Decimal/float carry Precision; whole numbers do not.
    const attributes = column?.attributes as Partial<DecimalNumberMetadata> | undefined;
    const info = context.userSettings?.numberFormattingInfo;
    const value = typeof raw === "number" && isFinite(raw) ? raw : null;
    const negativeSign = text(info?.negativeSign) ?? DEFAULT_NUMBER_FORMAT.negativeSign;

    const formatNumber = (next: number, precision: number): string => {
        try {
            return precision === 0
                ? context.formatting.formatInteger(next)
                : context.formatting.formatDecimal(next, precision);
        } catch {
            return `${next}`;
        }
    };

    return {
        value,
        display: value === null ? "" : text(column?.formatted) ?? `${value}`,
        entityName: currentEntityName(context),
        columnName: text(attributes?.LogicalName),
        kindHint: kindFromAttribute(attributes),
        precision: typeof attributes?.Precision === "number" ? attributes.Precision : null,
        min: typeof attributes?.MinValue === "number" ? attributes.MinValue : null,
        max: typeof attributes?.MaxValue === "number" ? attributes.MaxValue : null,
        // Group separators are not trimmed: a no-break space is a real one.
        numberFormat: {
            decimalSeparator: text(info?.numberDecimalSeparator) ?? DEFAULT_NUMBER_FORMAT.decimalSeparator,
            groupSeparator: info?.numberGroupSeparator ?? DEFAULT_NUMBER_FORMAT.groupSeparator,
            negativeSign,
        },
        currencyFormat: {
            decimalSeparator: text(info?.currencyDecimalSeparator) ?? DEFAULT_NUMBER_FORMAT.decimalSeparator,
            groupSeparator: info?.currencyGroupSeparator ?? DEFAULT_NUMBER_FORMAT.groupSeparator,
            negativeSign,
        },
        currencyDigits: typeof info?.currencyDecimalDigits === "number" ? info.currencyDecimalDigits : 2,
        currencyId: formCurrencyId(context),
        formatNumber,
        formatCurrency: (next, precision, symbol) => {
            try {
                return context.formatting.formatCurrency(next, precision, symbol);
            } catch {
                return `${symbol}${formatNumber(next, precision)}`;
            }
        },
    };
};

/** The native hint an empty field shows while focused, per kind of column. */
const FOCUS_HINTS: Record<Exclude<TextFormat, "text"> | "number", [string, string]> = {
    number: ["provide-number-placeholder", "Provide a number"],
    email: ["provide-email-placeholder", "Provide an email"],
    phone: ["provide-phone-placeholder", "e.g. (123) 456-7890"],
    url: ["provide-url-placeholder", "Provide a URL"],
};

const focusHint = (context: ComponentFramework.Context<IInputs>, kind: TextFormat | "number"): string | null => {
    const hint = kind === "text" ? undefined : FOCUS_HINTS[kind];
    if (!hint || text(context.parameters.fieldPlaceholder?.raw) !== null) {
        return null;
    }
    return resource(context, hint[0], hint[1]);
};

const readFieldConfig = (context: ComponentFramework.Context<IInputs>): FieldConfig => {
    const column = context.parameters.hostColumn;
    // The type-group makes the generated typings treat every column as untyped.
    const raw = column?.raw as unknown;

    if (isNumberColumn(column?.type, raw, column?.attributes)) {
        return {
            ...readSharedFieldConfig(context),
            value: "",
            number: readNumberFieldConfig(context, raw),
            focusPlaceholder: focusHint(context, "number"),
            textFormat: "text",
            multiline: false,
            rows: 1,
            autoGrow: false,
            maxLength: undefined,
        };
    }

    const attributes = column?.attributes as StringMetadata | undefined;
    const layout = oneOf<FieldLayout>(
        context.parameters.fieldLayout?.raw,
        ["auto", "singleline", "multiline"],
        "auto",
    );
    const multiline = resolveMultiline(layout, column?.type, attributes?.MaxLength);
    const textFormat = multiline ? "text" : textFormatOf(attributes);

    return {
        ...readSharedFieldConfig(context),
        value: (raw as string | null) ?? "",
        number: null,
        // Email/phone/URL only exist as single-line text columns.
        textFormat,
        focusPlaceholder: focusHint(context, textFormat),
        multiline,
        rows: clampRows(context.parameters.fieldRows?.raw),
        autoGrow: multiline && context.parameters.autoGrow?.raw === "yes",
        maxLength: attributes?.MaxLength,
    };
};

export const readConfig = (context: ComponentFramework.Context<IInputs>): HelpConfig => {
    // "example.pt" means the site, not <org>/example.pt.
    const typedUrl = text(context.parameters.learnMoreUrl?.raw);
    const learnMoreUrl = typedUrl === null ? null : normalizeLinkUrl(typedUrl);
    const help = prepareHelpHtml(text(context.parameters.htmlContent?.raw));
    const field = readFieldConfig(context);

    return {
        html: help.html,
        hasContent: help.hasContent,
        images: help.images,
        title: text(context.parameters.helpTitle?.raw),
        icon: oneOf<IconName>(
            context.parameters.icon?.raw,
            ["info", "question", "lightbulb", "warning", "book"],
            "info",
        ),
        clickAction: oneOf<IconClickAction>(
            context.parameters.iconClickAction?.raw,
            ["popover", "url"],
            "popover",
        ),
        openOn: oneOf<OpenOn>(context.parameters.openOn?.raw, ["click", "hover"], "click"),
        learnMoreUrl: learnMoreUrl !== null && isAllowedLinkUrl(learnMoreUrl) ? learnMoreUrl : null,
        learnMoreLabel: text(context.parameters.learnMoreLabel?.raw)
            ?? resource(context, "learn-more-default-label", "Learn more"),
        maxWidth: clampWidth(context.parameters.maxWidth?.raw),
        // Named after the field, so a list of buttons (screen readers) tells
        // the help icons apart; just "Help" when the form gives no label.
        accessibleLabel: text(context.parameters.accessibleLabel?.raw)
            ?? (field.label !== ""
                ? fill(resource(context, "help-button-field-label", "Help: {0}"), field.label)
                : resource(context, "help-button-default-label", "Help")),
        field,
    };
};
