// The help HTML is the one place where maker content reaches the page, so the
// sanitiser's rules are pinned here: what is removed, which links and images
// survive, and when the help counts as empty.
import { test } from "node:test";
import assert from "node:assert/strict";
import "./support/dom.mjs";
import { lib } from "./support/lib.mjs";

const { sanitizeHelpHtml, hasRenderableContent, isAllowedLinkUrl, isAllowedImageUrl, normalizeLinkUrl, prepareHelpHtml } = lib("sanitize");

/** The sanitised HTML parsed back, to look at elements and attributes. */
const parse = (html) => {
    const div = document.createElement("div");
    div.innerHTML = sanitizeHelpHtml(html);
    return div;
};
const hrefs = (html) => [...parse(html).querySelectorAll("a")].map((a) => a.getAttribute("href"));
const srcs = (html) => [...parse(html).querySelectorAll("img")].map((img) => img.getAttribute("src"));

test("scripts, styles, frames, forms and event handlers are removed", () => {
    const out = sanitizeHelpHtml(
        "<script>alert(1)</script><style>p{}</style><iframe src='https://x.pt'></iframe>" +
        "<form><input></form><svg><script>1</script></svg><object data='x'></object><embed src='x'>" +
        "<p onclick='alert(1)' onmouseover='x()'>text</p><img src='https://x.pt/a.png' onerror='alert(1)'>",
    );
    for (const bad of ["<script", "<style", "<iframe", "<form", "<input", "<svg", "<object", "<embed", "onclick", "onmouseover", "onerror", "alert("]) {
        assert.equal(out.includes(bad), false, `${bad} must not survive: ${out}`);
    }
    assert.match(out, /<p>text<\/p>/);
});

test("what is inside svg, math, iframe, noscript, textarea and the like does not show as loose text", () => {
    const div = parse(
        "<p>keep</p><svg><text>svg-text</text><title>svg-title</title></svg><math><mi>math-x</mi></math>" +
        "<iframe>frame-text</iframe><noscript>noscript-text</noscript><textarea>area-text</textarea>" +
        "<template><p>template-text</p></template><video>video-text</video><audio>audio-text</audio>" +
        "<title>title-text</title><xmp>xmp-text</xmp><noembed>noembed-text</noembed>",
    );
    assert.equal(div.textContent, "keep");
});

test("the text of other removed tags stays (a button's label, a form's text)", () => {
    assert.equal(parse("<form>Name <button>Send</button></form>").textContent, "Name Send");
});

test("style, class, id and data- attributes are dropped; accessibility ones stay", () => {
    const p = parse("<p style='color:red' class='c' id='i' data-x='1' aria-label='l' title='t' dir='rtl' lang='pt'>a</p>").querySelector("p");
    for (const name of ["style", "class", "id", "data-x"]) assert.equal(p.hasAttribute(name), false, name);
    assert.deepEqual(["aria-label", "title", "dir", "lang"].map((n) => p.getAttribute(n)), ["l", "t", "rtl", "pt"]);
});

test("javascript: and data: links lose their href, however they are written", () => {
    assert.deepEqual(
        hrefs("<a href='javascript:alert(1)'>a</a><a href=' JaVaScRiPt:alert(1)'>b</a><a href='&#106;avascript:alert(1)'>c</a>" +
            "<a href='java\tscript:1'>d</a><a href='data:text/html,x'>e</a><a href='vbscript:x'>f</a>"),
        [null, null, null, null, null, null],
    );
});

test("allowed links open in a new tab without access to the form", () => {
    const html = "<a href='https://x.pt' target='_self'>a</a><a href='mailto:a@example.pt'>b</a><a href='tel:+351'>c</a><a href='/WebResources/x.htm'>d</a>";
    assert.deepEqual(hrefs(html), ["https://x.pt", "mailto:a@example.pt", "tel:+351", "/WebResources/x.htm"]);
    for (const a of parse(html).querySelectorAll("a")) {
        assert.equal(a.getAttribute("target"), "_blank");
        assert.equal(a.getAttribute("rel"), "noopener noreferrer");
    }
});

test("a bare domain is the site, not a path in the org", () => {
    assert.deepEqual(hrefs("<a href='example.pt'>a</a><a href='www.example.com/x'>b</a>"), ["https://example.pt", "https://www.example.com/x"]);
    assert.equal(normalizeLinkUrl("example.pt"), "https://example.pt");
});

test("Learn more URL rules", () => {
    for (const ok of ["https://example.pt", "http://example.pt", "mailto:a@example.pt", "tel:+351210000000", "/WebResources/x.htm"]) {
        assert.equal(isAllowedLinkUrl(ok), true, ok);
    }
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "vbscript:x", "file:///c:/x"]) {
        assert.equal(isAllowedLinkUrl(bad), false, bad);
    }
});

test("images: HTTPS and the org's own paths stay; http and data: go", () => {
    assert.deepEqual(
        srcs("<img src='https://x.pt/a.png'><img src='http://x.pt/a.png'><img src='data:image/png;base64,AAA'>" +
            "<img src='/WebResources/a.png' alt='A' width='10'><img src='javascript:x'>"),
        ["https://x.pt/a.png", "/WebResources/a.png"],
    );
    assert.equal(isAllowedImageUrl("https://x.pt/a.png"), true);
    assert.equal(isAllowedImageUrl("/WebResources/a.png"), true);
    assert.equal(isAllowedImageUrl("http://x.pt/a.png"), false);
    assert.equal(isAllowedImageUrl("data:image/png;base64,AAA"), false);
});

test("images load straight away, never lazily, and always have an alt", () => {
    const [a, b] = parse("<img src='https://x.pt/a.png' loading='lazy'><img src='https://x.pt/b.png' alt='B'>").querySelectorAll("img");
    assert.deepEqual([a.getAttribute("alt"), a.getAttribute("loading")], ["", null]);
    assert.equal(b.getAttribute("alt"), "B");
});

test("the help lists the images that survive, to load them before it opens", () => {
    const help = prepareHelpHtml("<p>x</p><img src='/WebResources/a.png'><img src='javascript:x'><img src='https://x.pt/b.png'>");
    assert.deepEqual(help.images, ["/WebResources/a.png", "https://x.pt/b.png"]);
    assert.deepEqual(prepareHelpHtml("<p>no images</p>").images, []);
});

test("ordinary formatting survives", () => {
    const html = "<h2>T</h2><p><strong>s</strong> <em>i</em> <u>u</u> H<sub>2</sub>O x<sup>2</sup></p><ul><li>a<ol><li>b</li></ol></li></ul>" +
        "<table><thead><tr><th scope='col' colspan='2'>h</th></tr></thead><tbody><tr><td rowspan='2'>1</td></tr></tbody></table>" +
        "<blockquote>q</blockquote><pre><code>c</code></pre><hr>";
    const div = parse(html);
    for (const tag of ["h2", "strong", "em", "u", "sub", "sup", "ul", "ol", "li", "table", "th", "td", "blockquote", "pre", "code", "hr"]) {
        assert.ok(div.querySelector(tag), tag);
    }
    assert.equal(div.querySelector("th").getAttribute("colspan"), "2");
    assert.equal(div.querySelector("td").getAttribute("rowspan"), "2");
});

test("help that shows nothing counts as empty", () => {
    const cases = [
        ["<p>&nbsp;</p>", false], ["<p>&#160;</p>", false], ["<p><br></p>", false], ["<div><br></div>", false],
        ["<ul></ul>", false], ["<table><tr><td></td></tr></table>", false], ["<hr>", false],
        ["<p>&nbsp;</p><p>&nbsp;</p>\n", false], ["<p>\u200b</p>", false], ["<script>alert(1)</script>", false],
        ["<img src='javascript:x'>", false], ["<img src='http://x.pt/a.png'>", false], ["", false], ["   ", false],
        ["<p>Olá</p>", true], ["<ul><li>a</li></ul>", true], ["<table><tr><td>1</td></tr></table>", true],
        ["<img src='https://x.pt/a.png'>", true], ["<img src='/WebResources/a.png'>", true], ["0", true],
        ["<p>&nbsp;x&nbsp;</p>", true],
    ];
    for (const [html, expected] of cases) {
        assert.equal(hasRenderableContent(sanitizeHelpHtml(html)), expected, JSON.stringify(html));
    }
});
