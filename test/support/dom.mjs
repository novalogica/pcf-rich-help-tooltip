// A jsdom page for the component tests. Import it before anything that loads
// React, DOMPurify or the control: they look for `window` when first loaded.
import { createRequire } from "node:module";
import { after } from "node:test";
import { JSDOM } from "jsdom";

export const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
// Its animation-frame timer would keep the test process alive.
after(() => dom.window.close());

for (const key of [
    "window", "document", "navigator", "HTMLElement", "HTMLInputElement", "HTMLTextAreaElement", "Node", "Element",
    "Event", "KeyboardEvent", "CustomEvent", "FocusEvent", "MouseEvent", "EventTarget", "MutationObserver",
    "DocumentFragment", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "NodeFilter",
]) {
    // defineProperty, because Node's own `navigator` is a getter.
    Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true, writable: true });
}

// jsdom has no layout, nor the observers Fluent's positioning uses when a popover opens.
class NoopObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
}
for (const name of ["ResizeObserver", "IntersectionObserver"]) {
    if (!dom.window[name]) dom.window[name] = NoopObserver;
    Object.defineProperty(globalThis, name, { value: dom.window[name], configurable: true, writable: true });
}

// React's scheduler (ReactDOM's copy, and the one Fluent loads) would hold a
// Node MessageChannel open and the process would never exit; without one it
// falls back to setTimeout. Nothing under test needs it.
delete globalThis.MessageChannel;

const require = createRequire(import.meta.url);
export const React = require("react");
export const ReactDOM = require("react-dom");
export const { act } = require("react-dom/test-utils");
export { require };

/** Lets promises (Web API reads, metadata) settle inside act. */
export const flush = (rounds = 20) => act(async () => { for (let i = 0; i < rounds; i++) await Promise.resolve(); });

/** Types into an input or textarea the way React notices. */
export const typeInto = (element, text) => act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value").set.call(element, text);
    element.dispatchEvent(new window.Event("input", { bubbles: true }));
});

export const keyDown = (element, init) => act(() => {
    element.dispatchEvent(new window.KeyboardEvent("keydown", { bubbles: true, ...init }));
});

/** A container in the page, with render and unmount. */
export const mount = () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    return {
        container,
        /** Like the host: returns before passive effects run, so the DOM is the first painted frame. */
        renderRaw: (element) => ReactDOM.render(element, container),
        render: (element) => act(() => { ReactDOM.render(element, container); }),
        input: () => container.querySelector("input, textarea"),
        unmount: () => {
            act(() => { ReactDOM.unmountComponentAtNode(container); });
            container.remove();
        },
    };
};
