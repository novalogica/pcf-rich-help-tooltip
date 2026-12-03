import * as React from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Input, Textarea } from "@fluentui/react-components";
import { FieldConfig } from "../lib/config";
import { isCommitKey } from "../lib/keys";
import { actionHref, isActionEnabled, TextFormat, valueToSave } from "../lib/text-format";
import { cx, fill } from "../lib/util";
import { ActionIcon } from "./icons";
import { HostSync, useDraft } from "./use-draft";
import { useCommitOnce, useFieldProps, useSaveKey } from "./use-field-props";

export interface HelpFieldProps {
    field: FieldConfig;
    host: HostSync;
    onCommit: (value: string) => void;
    getString: (key: string, fallback: string) => string;
    /** Phone action: besides `tel:`, open a Phone Call quick create like the native field. */
    onPhoneCall?: (phone: string) => void;
}

/** Phone and email keyboards on phones; autofill hints for the browser. */
const INPUT_HINTS: Record<TextFormat, { inputMode?: "email" | "tel" | "url"; autoComplete?: string }> = {
    text: {},
    email: { inputMode: "email", autoComplete: "email" },
    phone: { inputMode: "tel", autoComplete: "tel" },
    url: { inputMode: "url", autoComplete: "url" },
};

/** The native field's names for its buttons; the phone one names the number ({0}). */
const ACTION_LABELS: Record<Exclude<TextFormat, "text">, [string, string]> = {
    email: ["send-email-label", "Send new email to provided address"],
    phone: ["call-label", "Call phone number {0}"],
    url: ["open-website-label", "Navigate to website"],
};

/**
 * Sizes a textarea to its text. Resetting to "auto" first lets it shrink again;
 * at "auto" the rows attribute sets the height, so rows acts as the minimum.
 */
const fitToContent = (element: HTMLTextAreaElement | null): void => {
    if (!element) {
        return;
    }
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
};

/**
 * Renders the editor for a text column, so the help icon can sit inline with
 * it instead of needing its own slot in the form section layout.
 *
 * The value is committed on blur (and on Enter for single-line columns, and on
 * Ctrl+S), which is how a native model-driven text field behaves: business
 * rules and OnChange handlers fire once the user leaves the field, not on
 * every keystroke. The text follows the host as useDraft describes.
 */
export const HelpField = ({ field, host, onCommit, getString, onPhoneCall }: HelpFieldProps): React.ReactElement => {
    const draft = useDraft(field.value, host);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const autoGrow = field.multiline && field.autoGrow;

    // Before paint, so typing never shows a frame with a scrollbar.
    useLayoutEffect(() => {
        if (autoGrow) {
            fitToContent(textareaRef.current);
        }
    }, [autoGrow, draft.text]);

    // A narrower field wraps the text onto more lines, so width changes (form
    // resize, side pane) need a refit too. Height changes are ours; skip them.
    useEffect(() => {
        const element = textareaRef.current;
        if (!autoGrow || !element || typeof ResizeObserver === "undefined") {
            return undefined;
        }
        let width = element.clientWidth;
        const observer = new ResizeObserver(() => {
            if (element.clientWidth !== width) {
                width = element.clientWidth;
                fitToContent(element);
            }
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, [autoGrow]);

    // The last value that was saved: the email/phone/URL button follows it
    // rather than the text being typed, so it appears once the value is in,
    // like the native field, not letter by letter.
    const [saved, setSaved] = useState(field.value);

    const send = useCommitOnce(field.value, onCommit);

    // Validation (e.g. "Enter a valid email address.") is the platform's: it
    // checks the value the control hands over and shows its own message under
    // the field, so the value goes through as typed.
    const commit = (): void => {
        if (field.readOnly) {
            return;
        }
        // Show what is saved, e.g. "youtube.com" becomes "https://youtube.com".
        const next = valueToSave(draft.text, field.textFormat);
        // With nothing typed, the text is the host's value: it stands, unless
        // it needs normalizing ("site.pt" saved without its scheme).
        if (!draft.edited.current && next === draft.text) {
            return;
        }
        draft.settle(next);
        setSaved(next);
        send(next.trim() === "" ? "" : next);
    };

    const { props } = useFieldProps(field, commit, draft.refresh);
    useSaveKey(field.multiline ? textareaRef : inputRef, commit, field.multiline);
    const shared = { ...props, value: draft.text, maxLength: field.maxLength };

    // The button follows the host's value. Before paint, like the text.
    useLayoutEffect(() => {
        setSaved(field.value);
    }, [field.value]);

    if (field.multiline) {
        return (
            <Textarea
                {...shared}
                className={cx("rht-field rht-field-multiline", field.readOnly && "rht-field-readonly")}
                rows={field.rows}
                resize="none"
                ref={textareaRef}
                // Fluent caps the textarea at 260px, which would cut a tall Rows
                // short and stop auto-grow. When growing, the scrollbar would
                // only flash while the height catches up, so it is hidden.
                textarea={{ style: autoGrow ? { maxHeight: "none", overflowY: "hidden" } : { maxHeight: "none" } }}
                onChange={(_, data) => draft.type(data.value)}
            />
        );
    }

    const format = field.textFormat;
    const input = (
        <Input
            {...shared}
            {...INPUT_HINTS[format]}
            ref={inputRef}
            className={cx(format === "text" ? "rht-field" : "rht-field-input", field.readOnly && "rht-field-readonly")}
            onChange={(_, data) => draft.type(data.value)}
            onKeyDown={(event) => {
                if (isCommitKey(event)) {
                    commit();
                }
            }}
        />
    );
    if (format === "text") {
        return input;
    }

    // A square button joined to the right of the box, for the saved value,
    // also on a read-only field: none without a value, disabled for an email
    // address that is not valid. Only the button comes and goes; swapping the
    // wrapper would remount the input and drop the focus.
    const href = actionHref(saved, format);
    const enabled = isActionEnabled(saved, format);
    const label = fill(getString(...ACTION_LABELS[format]), saved.trim());
    return (
        <div className={cx("rht-field rht-field-with-action", href === null && "rht-field-no-action")}>
            {input}
            {href !== null && !enabled && (
                <a
                    className={`rht-field-action rht-field-action-${format} rht-field-action-disabled`}
                    role="link"
                    aria-disabled="true"
                    aria-label={label}
                    title={label}
                >
                    <ActionIcon format={format} />
                </a>
            )}
            {href !== null && enabled && (
                <a
                    className={`rht-field-action rht-field-action-${format}`}
                    href={href}
                    target={format === "url" ? "_blank" : undefined}
                    rel={format === "url" ? "noopener noreferrer" : undefined}
                    aria-label={label}
                    title={label}
                    // tel: still opens the dialler; this adds the quick create.
                    onClick={format === "phone" && onPhoneCall ? () => onPhoneCall(saved.trim()) : undefined}
                >
                    <ActionIcon format={format} />
                </a>
            )}
        </div>
    );
};
