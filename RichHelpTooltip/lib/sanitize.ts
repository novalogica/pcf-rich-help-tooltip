import DOMPurify from "dompurify";

/**
 * Tags needed for formatted text, links, images and simple tables.
 * Anything else (script, style, iframe, object, form, ...) is dropped.
 */
const ALLOWED_TAGS = [
    "h1", "h2", "h3", "h4", "h5", "h6",
    "p", "br", "hr", "span", "div",
    "strong", "b", "em", "i", "u", "s", "small", "mark", "sub", "sup",
    "code", "pre", "blockquote",
    "ul", "ol", "li", "dl", "dt", "dd",
    "a", "img", "figure", "figcaption",
    "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption",
];

/**
 * No `style`, `class` or `id`: inline CSS is an escape hatch out of the
 * control's own styles, and ids would collide with the host form.
 */
const ALLOWED_ATTR = [
    "href", "target", "rel", "title",
    "src", "alt", "width", "height",
    "colspan", "rowspan", "scope",
    "dir", "lang",
];

const LINK_PROTOCOLS = ["https:", "http:", "mailto:", "tel:"];

/** `scheme:` at the start of a value. */
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

const stripControlChars = (value: string): string =>
    // eslint-disable-next-line no-control-regex
    value.replace(/[\u0000-\u0020\u00a0\u1680\u180e\u2000-\u2029\u205f\u3000]/g, "");

/**
 * True when the URL has no scheme of its own, i.e. it resolves against the app
 * origin. This is what lets makers point `<img>` at a web resource shipped in
 * the same solution, for example `/WebResources/nl_help_diagram.png`.
 */
const isRelativeUrl = (url: string): boolean => {
    const value = stripControlChars(url);
    if (value === "" || value.startsWith("//")) {
        return false;
    }
    return !SCHEME.test(value);
};

const schemeOf = (url: string): string | null => {
    const match = SCHEME.exec(stripControlChars(url));
    return match ? match[0].toLowerCase() : null;
};

/** A host name at the start: "example.pt", "www.site.com", "site.com:8080". */
const BARE_HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?(?=$|[/?#])/i;

/**
 * Turns a web address typed without a scheme into an absolute one, so
 * "example.pt" opens example.pt instead of resolving to <org>/example.pt. Anything that
 * already has a scheme, or reads as a path ("/WebResources/x.htm", "./x",
 * "../x", "?q", "#part", or a first segment that is not a host name) is left
 * alone. Paths in the org should start with "/": "help.htm" alone looks like a
 * host name and becomes https://help.htm.
 */
export const normalizeLinkUrl = (url: string): string => {
    const value = url.trim();
    if (value === "" || /^[/.?#]/.test(value)) {
        return value;
    }
    // Before the scheme check: "site.com:8080" would otherwise read as scheme "site.com:".
    if (BARE_HOST.test(value)) {
        return `https://${value}`;
    }
    return value;
};

/** Links: https/http/mailto/tel, or same-origin relative. Never `javascript:`. */
export const isAllowedLinkUrl = (url: string): boolean => {
    if (isRelativeUrl(url)) {
        return true;
    }
    const scheme = schemeOf(url);
    return scheme !== null && LINK_PROTOCOLS.indexOf(scheme) !== -1;
};

/**
 * Images: HTTPS, a relative path (solution web resources), or `//host/x`,
 * which loads over the page's HTTPS. Plain HTTP is rejected so a tooltip can't
 * downgrade a secure page, and `data:` is rejected because
 * `data:image/svg+xml` can carry script.
 */
export const isAllowedImageUrl = (url: string): boolean => {
    if (isRelativeUrl(url)) {
        return true;
    }
    const value = stripControlChars(url);
    if (value.startsWith("//")) {
        return true;
    }
    return schemeOf(url) === "https:";
};

let hooksRegistered = false;

const registerHooks = (): void => {
    if (hooksRegistered) {
        return;
    }
    hooksRegistered = true;

    DOMPurify.addHook("afterSanitizeAttributes", (node: Node) => {
        const element = node as Element;
        if (typeof element.getAttribute !== "function") {
            return;
        }

        if (element.tagName === "A") {
            const raw = element.getAttribute("href");
            const href = raw === null ? null : normalizeLinkUrl(raw);
            if (href !== null && href !== raw) {
                element.setAttribute("href", href);
            }
            if (href === null || !isAllowedLinkUrl(href)) {
                element.removeAttribute("href");
                element.removeAttribute("target");
                element.removeAttribute("rel");
                return;
            }
            // External links leave the app, so never hand the opened page a
            // window.opener reference back to the form.
            element.setAttribute("target", "_blank");
            element.setAttribute("rel", "noopener noreferrer");
        }

        if (element.tagName === "IMG") {
            const src = element.getAttribute("src");
            if (src === null || !isAllowedImageUrl(src)) {
                element.remove();
                return;
            }
            if (element.getAttribute("alt") === null) {
                element.setAttribute("alt", "");
            }
        }
    });
};

/**
 * Turns maker-authored HTML into markup that is safe to inject.
 * Scripts, event handlers (`onerror`, `onload`, ...) and `javascript:` URLs
 * never survive: DOMPurify drops them, and the hooks above narrow what is
 * left to the URL schemes this control accepts.
 */
export const sanitizeHelpHtml = (html: string | null | undefined): string => {
    if (html === null || html === undefined || html.trim() === "") {
        return "";
    }
    registerHooks();

    return DOMPurify.sanitize(html, {
        ALLOWED_TAGS,
        ALLOWED_ATTR,
        ALLOW_DATA_ATTR: false,
        ALLOW_ARIA_ATTR: true,
        // Added to DOMPurify's own list (svg, iframe, noscript, script, style,
        // title, …), whose content goes with the tag instead of showing as text.
        ADD_FORBID_CONTENTS: ["textarea"],
        // No USE_PROFILES: it merges DOMPurify's own (much wider) allow list
        // into the one above instead of replacing it.
        ALLOW_UNKNOWN_PROTOCOLS: false,
        RETURN_TRUSTED_TYPE: false,
    }) as string;
};

/** Whitespace, including &nbsp; (covered by \s) and zero-width characters. */
const BLANK = /[\s\u200b-\u200d\u2060\ufeff]/g;

/**
 * Sanitized markup parsed rather than stripped with a regex, so entities are
 * decoded. A template's content is inert: images are not fetched.
 */
const parsed = (sanitizedHtml: string): DocumentFragment => {
    const template = document.createElement("template");
    template.innerHTML = sanitizedHtml;
    return template.content;
};

/**
 * True when the sanitized markup still has something to read: text, or an
 * image (only allowed ones survive sanitizing). What rich-text editors leave
 * behind when the text is deleted, such as `<p>&nbsp;</p>` or `<p><br></p>`,
 * does not count, nor do empty lists or tables or a lone `<hr>`.
 */
export const hasRenderableContent = (sanitizedHtml: string): boolean => {
    if (sanitizedHtml.trim() === "") {
        return false;
    }
    const content = parsed(sanitizedHtml);
    return content.querySelector("img") !== null ||
        (content.textContent ?? "").replace(BLANK, "") !== "";
};

const imagesOf = (sanitizedHtml: string): string[] =>
    sanitizedHtml.includes("<img")
        ? Array.from(parsed(sanitizedHtml).querySelectorAll("img"), (img) => img.getAttribute("src") ?? "")
            .filter((src) => src !== "")
        : [];

export interface PreparedHelp {
    /** Sanitized: safe to hand to dangerouslySetInnerHTML. */
    html: string;
    /** See hasRenderableContent. */
    hasContent: boolean;
    /** The images' addresses, to load them before the popover opens. */
    images: string[];
}

/** Recent results by raw HTML; small, as a form has a handful of help texts. */
const prepared = new Map<string, PreparedHelp>();
const PREPARED_LIMIT = 50;

/**
 * Sanitizes the help HTML and checks it for content, once per distinct HTML:
 * the form re-renders the control often, and the result depends on the HTML
 * alone.
 */
export const prepareHelpHtml = (html: string | null | undefined): PreparedHelp => {
    const key = html ?? "";
    let result = prepared.get(key);
    if (result === undefined) {
        const sanitized = sanitizeHelpHtml(key);
        result = { html: sanitized, hasContent: hasRenderableContent(sanitized), images: imagesOf(sanitized) };
        if (prepared.size >= PREPARED_LIMIT) {
            // Maps keep insertion order: drop the oldest.
            prepared.delete(prepared.keys().next().value as string);
        }
        prepared.set(key, result);
    }
    return result;
};
