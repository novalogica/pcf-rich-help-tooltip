import { normalizeLinkUrl } from "./sanitize";

/**
 * Single-line text columns formatted as email, phone or URL. The native field
 * shows an action next to the value (send an email, call, open the site); so
 * does the editor here.
 */
export type TextFormat = "text" | "email" | "phone" | "url";

/**
 * The format from the column's PCF metadata (`Format`, or `FormatName` on some
 * hosts: "Email", "Phone", "Url", "Text", "TickerSymbol"…). Not from the column
 * type, which the host reports unreliably through the type-group.
 */
export const textFormatOf = (attributes: unknown): TextFormat => {
    const metadata = attributes as { Format?: unknown; FormatName?: unknown } | undefined;
    const formatName = metadata?.FormatName as { Value?: unknown; value?: unknown } | string | undefined;
    const candidates = [
        metadata?.Format,
        typeof formatName === "object" && formatName !== null ? formatName.Value ?? formatName.value : formatName,
    ];
    for (const candidate of candidates) {
        const value = typeof candidate === "string" ? candidate.toLowerCase() : "";
        if (value === "email") return "email";
        if (value === "phone") return "phone";
        if (value === "url") return "url";
    }
    return "text";
};

/**
 * What is saved for a typed value: a URL typed as a bare domain is saved with
 * its scheme, as the native field does ("youtube.com" → "https://youtube.com");
 * emails and URLs lose surrounding spaces. Phones are kept as typed. Whether
 * the value is valid is for the platform to say.
 */
export const valueToSave = (value: string, format: TextFormat): string => {
    if (format === "url") {
        const trimmed = value.trim();
        return trimmed === "" ? "" : normalizeLinkUrl(trimmed);
    }
    return format === "email" ? value.trim() : value;
};

/**
 * Where the action next to the value goes, or null when there is nothing to
 * act on. Phone numbers keep only what a dialler understands.
 */
export const actionHref = (value: string, format: TextFormat): string | null => {
    const trimmed = value.trim();
    if (trimmed === "") {
        return null;
    }
    switch (format) {
        case "email":
            // Valid or not, like the native field; the platform flags a bad
            // one, and the button is then disabled (see `isActionEnabled`).
            return `mailto:${trimmed}`;
        case "phone": {
            const dial = trimmed.replace(/[^\d+*#,;]/g, "");
            return /\d/.test(dial) ? `tel:${dial}` : null;
        }
        case "url": {
            // "example.pt" is the site, as for the Learn more link; only web links.
            const url = normalizeLinkUrl(trimmed);
            return /^https?:\/\//i.test(url) ? url : null;
        }
        default:
            return null;
    }
};

/** Something@somewhere.tld, with no spaces: the shape the platform accepts. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Whether the action can be used. The native field keeps the email button but
 * disables it while the address is not valid ("abc"); phone and URL buttons
 * are always usable once there is something to act on.
 */
export const isActionEnabled = (value: string, format: TextFormat): boolean =>
    format !== "email" || EMAIL.test(value.trim());
