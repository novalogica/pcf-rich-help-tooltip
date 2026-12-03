import * as React from "react";
import { IconName } from "../lib/config";

/** Inline SVG, following the text colour through `currentColor`. */
const strokeProps = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.4,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
};

const GLYPHS: Record<IconName, React.ReactElement> = {
    info: (
        <>
            <circle cx="10" cy="10" r="7.3" {...strokeProps} />
            <path d="M10 9.2v4.4" {...strokeProps} />
            <circle cx="10" cy="6.6" r="0.95" fill="currentColor" />
        </>
    ),
    question: (
        <>
            <circle cx="10" cy="10" r="7.3" {...strokeProps} />
            <path d="M7.9 7.9a2.1 2.1 0 1 1 2.9 1.94c-.52.22-.8.63-.8 1.15v.51" {...strokeProps} />
            <circle cx="10" cy="13.7" r="0.95" fill="currentColor" />
        </>
    ),
    lightbulb: (
        <>
            <path
                d="M10 2.9a4.7 4.7 0 0 1 2.72 8.53c-.4.29-.65.72-.65 1.2v.32h-4.14v-.32c0-.48-.25-.91-.65-1.2A4.7 4.7 0 0 1 10 2.9Z"
                {...strokeProps}
            />
            <path d="M8.2 14.9h3.6M8.8 16.8h2.4" {...strokeProps} />
        </>
    ),
    warning: (
        <>
            <path
                d="M10 3.3c.36 0 .69.19.87.5l5.45 9.4a1 1 0 0 1-.87 1.5H4.55a1 1 0 0 1-.87-1.5l5.45-9.4c.18-.31.51-.5.87-.5Z"
                {...strokeProps}
            />
            <path d="M10 7.8v3.3" {...strokeProps} />
            <circle cx="10" cy="13" r="0.9" fill="currentColor" />
        </>
    ),
    book: (
        <>
            <path d="M10 5.6a2.9 2.9 0 0 0-2.3-1.1H3.5v10.1h4.2A2.9 2.9 0 0 1 10 15.7" {...strokeProps} />
            <path d="M10 5.6a2.9 2.9 0 0 1 2.3-1.1h4.2v10.1h-4.2a2.9 2.9 0 0 0-2.3 1.1" {...strokeProps} />
            <path d="M10 5.6v10.1" {...strokeProps} />
        </>
    ),
};

/** Decorative: the accessible name lives on the button that wraps it. */
export const HelpIcon = ({ name }: { name: IconName }): React.ReactElement => (
    <svg
        width="16"
        height="16"
        viewBox="0 0 20 20"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        focusable="false"
    >
        {GLYPHS[name]}
    </svg>
);

/** Small "X" used by the popover close button. */
export const DismissIcon = (): React.ReactElement => (
    <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
        <path d="m5.5 5.5 9 9M14.5 5.5l-9 9" {...strokeProps} />
    </svg>
);

/** The error mark in front of a field's message, like the form's own. */
export const ErrorIcon = (): React.ReactElement => (
    <svg className="rht-error-icon" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
        {/* Fluent's DismissCircle12Regular, the mark the native message uses. */}
        <path
            fill="currentColor"
            d="M7.85 4.15c.2.2.2.5 0 .7L6.71 6l1.14 1.15a.5.5 0 1 1-.7.7L6 6.71 4.85 7.85a.5.5 0 1 1-.7-.7L5.29 6 4.15 4.85a.5.5 0 1 1 .7-.7L6 5.29l1.15-1.14c.2-.2.5-.2.7 0M6 1a5 5 0 1 0 0 10A5 5 0 0 0 6 1M2 6a4 4 0 1 1 8 0 4 4 0 0 1-8 0"
        />
    </svg>
);

/** "Opens in a new tab" affordance next to the Learn more link. */
export const OpenExternalIcon = (): React.ReactElement => (
    <svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
        <path d="M11.5 4.3h4.2v4.2M15.7 4.3 9.4 10.6" {...strokeProps} />
        <path d="M14.3 11.6v3.4a1.6 1.6 0 0 1-1.6 1.6H5a1.6 1.6 0 0 1-1.6-1.6V7.3A1.6 1.6 0 0 1 5 5.7h3.4" {...strokeProps} />
    </svg>
);

/**
 * The action next to an email, phone or URL value, as the native field draws
 * it: Fluent's Mail, Call and Globe 20, regular at rest and filled on hover.
 * Paths copied rather than importing @fluentui/react-icons, which is not in the
 * platform library.
 */
const ACTION_PATHS = {
    email: {
        regular: "M15.5 4A2.5 2.5 0 0 1 18 6.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 2 14.5v-8A2.5 2.5 0 0 1 4.5 4zM17 7.96l-6.75 3.97a.5.5 0 0 1-.42.04l-.08-.04L3 7.96v6.54c0 .83.67 1.5 1.5 1.5h11c.83 0 1.5-.67 1.5-1.5zM15.5 5h-11C3.67 5 3 5.67 3 6.5v.3l7 4.12 7-4.12v-.3c0-.83-.67-1.5-1.5-1.5",
        filled: "M18 7.37v7.13a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 2 14.5V7.37l7.75 4.56c.15.1.35.1.5 0zM15.5 4a2.5 2.5 0 0 1 2.48 2.22L10 10.92l-7.98-4.7A2.5 2.5 0 0 1 4.5 4z",
    },
    phone: {
        regular: "m6.99 2.07-.72.21a3.5 3.5 0 0 0-2.45 2.86q-.44 3.1 1.96 7.25t5.3 5.33a3.5 3.5 0 0 0 3.7-.7l.55-.52a2 2 0 0 0 .25-2.62L14.22 12a1.5 1.5 0 0 0-1.65-.56l-2.05.63-.06.01c-.22.04-.74-.45-1.4-1.58-.67-1.18-.82-1.87-.63-2.04l1.05-.98a2.5 2.5 0 0 0 .57-2.85l-.66-1.47a2 2 0 0 0-2.4-1.1m1.49 1.5.66 1.47a1.5 1.5 0 0 1-.35 1.71l-1.04.98c-.67.63-.45 1.71.45 3.27.85 1.47 1.62 2.19 2.45 2.06l.12-.02 2.09-.64a.5.5 0 0 1 .55.19l1.36 1.88a1 1 0 0 1-.13 1.3l-.54.52a2.5 2.5 0 0 1-2.65.5q-2.55-1.01-4.8-4.9T4.81 5.28a2.5 2.5 0 0 1 1.75-2.04l.72-.22a1 1 0 0 1 1.2.55",
        filled: "M6.99 2.07A2 2 0 0 1 9.3 3l.08.15.66 1.47a2.5 2.5 0 0 1-.44 2.72l-.13.13-1.05.98c-.19.17-.04.86.64 2.04.6 1.06 1.1 1.56 1.35 1.58h.1l2.05-.64a1.5 1.5 0 0 1 1.56.45l.1.11 1.35 1.88a2 2 0 0 1-.13 2.5l-.12.12-.54.52a3.5 3.5 0 0 1-3.72.7q-2.9-1.17-5.29-5.33T3.82 5.14a3.5 3.5 0 0 1 2.26-2.8l.19-.06z",
    },
    url: {
        regular: "M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16m0-15c.66 0 1.4.59 2.02 1.9q.33.71.56 1.6H7.42q.23-.89.56-1.6C8.59 3.6 9.34 3 10 3M7.07 4.49q-.4.9-.68 2.01H3.94A7 7 0 0 1 7.7 3.38q-.36.5-.64 1.1M6.2 7.5a16 16 0 0 0 0 5H3.46a7 7 0 0 1 0-5zm.2 6q.26 1.12.68 2.01.28.61.64 1.1a7 7 0 0 1-3.77-3.11zm1.03 0h5.16a9 9 0 0 1-.56 1.6C11.41 16.4 10.66 17 10 17s-1.4-.59-2.02-1.9q-.33-.71-.56-1.6m5.37-1H7.21a15 15 0 0 1 0-5h5.58a15 15 0 0 1 0 5m.82 1h2.45a7 7 0 0 1-3.77 3.12q.36-.5.64-1.1.4-.9.68-2.02m2.93-1h-2.73a16 16 0 0 0 0-5h2.73a7 7 0 0 1 0 5m-4.25-9.12a7 7 0 0 1 3.77 3.12h-2.45a11 11 0 0 0-.68-2.01q-.28-.61-.64-1.1",
        filled: "M7.99 4.18q-.42 1-.67 2.32h5.36q-.26-1.32-.67-2.32-.46-1.1-1-1.66Q10.46 1.98 10 2q-.46-.02-1 .52-.55.56-1.01 1.66m-.1-1.9q-.47.65-.83 1.52-.49 1.19-.76 2.7H2.8c1-2.05 2.85-3.6 5.1-4.22m4.22 0q.47.65.83 1.52.48 1.19.76 2.7h3.5a8 8 0 0 0-5.09-4.22m5.5 5.22h-3.76a21 21 0 0 1 0 5h3.75a8 8 0 0 0 0-5m-.41 6h-3.5q-.27 1.52-.76 2.7-.36.88-.83 1.52a8 8 0 0 0 5.09-4.22M10 18q.46.02 1-.52.55-.56 1.01-1.66.42-1 .67-2.32H7.32q.26 1.32.67 2.32.46 1.1 1 1.66.54.54 1.01.52m-2.1-.28a8 8 0 0 1-5.1-4.22h3.5q.28 1.52.76 2.7.36.88.83 1.52M2.4 12.5h3.75a21 21 0 0 1 0-5H2.4a8 8 0 0 0 0 5M7 10q0-1.31.16-2.5h5.68a19 19 0 0 1 0 5H7.16Q7 11.31 7 10",
    },
};

/** Both variants; styles.css shows the filled one on hover and focus. */
export const ActionIcon = ({ format }: { format: keyof typeof ACTION_PATHS }): React.ReactElement => (
    <>
        <svg className="rht-icon-regular" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <path fill="currentColor" d={ACTION_PATHS[format].regular} />
        </svg>
        <svg className="rht-icon-filled" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <path fill="currentColor" d={ACTION_PATHS[format].filled} />
        </svg>
    </>
);
