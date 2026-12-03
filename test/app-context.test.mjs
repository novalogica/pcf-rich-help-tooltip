// The host may change the same context object in place between
// updateViews, and the help HTML is sanitised only when it changes. A file of
// its own because it wraps DOMPurify.
import { test } from "node:test";
import assert from "node:assert/strict";
import { React, act, flush, mount, require } from "./support/dom.mjs";
import { src } from "./support/lib.mjs";

const DOMPurify = require("dompurify");
let sanitized = 0;
const sanitize = DOMPurify.sanitize;
DOMPurify.sanitize = function (...args) {
    sanitized++;
    return sanitize.apply(this, args);
};
const { App } = src("App");

const context = (value, html, disabled = false, extra = {}) => ({
    parameters: {
        hostColumn: {
            raw: value, formatted: value, type: "SingleLine.Text",
            attributes: { LogicalName: "nl_t", Format: "Text", MaxLength: 100, DisplayName: "T" },
            security: { editable: true, readable: true },
        },
        htmlContent: { raw: html },
        ...extra,
    },
    mode: { isControlDisabled: disabled, label: "T", contextInfo: { entityId: "r1", entityTypeName: "account" } },
    userSettings: { userId: "{U1}", numberFormattingInfo: {} },
    formatting: {},
    resources: { getString: (k) => k },
    webAPI: {},
    utils: { getEntityMetadata: () => new Promise(() => {}) },
    navigation: { openUrl: () => {} },
});

const m = mount();
const render = (c) => m.render(React.createElement(App, { hostTick: 0, outputPending: () => false, context: c, onCommit: () => {} }));
const hasIcon = () => m.container.querySelector(".rht-trigger") !== null;

test("changes made in place on the same context object are picked up", () => {
    const c = context("a", "<p>Help</p>");
    render(c);
    assert.equal(m.input().value, "a");
    assert.equal(hasIcon(), true);
    c.parameters.hostColumn.raw = "b";
    c.parameters.hostColumn.formatted = "b";
    render(c);
    assert.equal(m.input().value, "b", "new value");
    c.parameters.htmlContent.raw = "<p>&nbsp;</p>";
    render(c);
    assert.equal(hasIcon(), false, "empty help hides the icon");
    c.mode.isControlDisabled = true;
    render(c);
    assert.equal(m.input().readOnly, true, "read-only");
});

test("a new context object each time behaves the same", () => {
    render(context("c", "<p>Other</p>"));
    assert.equal(m.input().value, "c");
    assert.equal(hasIcon(), true);
});

test("the help button announces a dialog only when a click opens one", () => {
    const haspopup = () => m.container.querySelector(".rht-trigger").getAttribute("aria-haspopup");
    render(context("a", "<p>Help</p>"));
    assert.equal(haspopup(), "dialog", "click (default)");
    render(context("a", "<p>Help</p>", false, { openOn: { raw: "hover" } }));
    assert.equal(haspopup(), null, "hover: a preview, not a dialog");
    render(context("a", "<p>Help</p>", false, { iconClickAction: { raw: "url" }, learnMoreUrl: { raw: "https://example.pt" } }));
    assert.equal(haspopup(), null, "the icon opens the link");
});

test("hover mode: the popover closes when focus leaves it and the icon, not before", async () => {
    const outside = document.createElement("input");
    document.body.appendChild(outside);
    const surface = () => m.container.querySelector(".rht-surface");
    render(context("a", "<p>Help</p>", false, { openOn: { raw: "hover" } }));
    const trigger = m.container.querySelector(".rht-trigger");
    act(() => { trigger.focus(); });
    act(() => { trigger.click(); });
    await flush();
    assert.ok(surface(), "opened from the keyboard");
    act(() => { m.container.querySelector(".rht-close").focus(); });
    await flush();
    assert.ok(surface(), "Tab onto Close: still open");
    act(() => { outside.focus(); });
    await flush();
    assert.equal(surface(), null, "Tab out of it: closed");
    outside.remove();
});

test("help images start loading with the form, before the popover opens", () => {
    const loaded = [];
    const Image = globalThis.Image;
    globalThis.Image = class { set src(value) { loaded.push(value); } };
    try {
        const html = "<p>Help</p><img src='https://x.pt/help.png' alt='H'>";
        render(context("a", html));
        assert.equal(m.container.querySelector(".rht-surface"), null, "still closed");
        assert.deepEqual(loaded, ["https://x.pt/help.png"]);
        render(context("b", html));
        assert.deepEqual(loaded, ["https://x.pt/help.png"], "once");
    } finally {
        globalThis.Image = Image;
    }
});

test("the same help HTML is not sanitised again on every render", () => {
    const before = sanitized;
    for (let i = 0; i < 20; i++) render(context(`v${i}`, "<p>Other</p>"));
    assert.equal(sanitized - before, 0);
    render(context("x", "<p>Changed</p>"));
    assert.equal(sanitized - before, 1, "new HTML: sanitised once");
    assert.equal(m.input().value, "x");
});
