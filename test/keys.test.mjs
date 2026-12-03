import { test } from "node:test";
import assert from "node:assert/strict";
import { lib } from "./support/lib.mjs";

const { isCommitKey } = lib("keys");

test("a plain Enter commits", () => {
    assert.equal(isCommitKey({ key: "Enter", keyCode: 13, nativeEvent: { isComposing: false } }), true);
    assert.equal(isCommitKey({ key: "Enter" }), true);
});

test("the Enter that ends an IME composition does not commit", () => {
    assert.equal(isCommitKey({ key: "Enter", keyCode: 13, nativeEvent: { isComposing: true } }), false);
    // Safari: isComposing already false, but keyCode 229.
    assert.equal(isCommitKey({ key: "Enter", keyCode: 229, nativeEvent: { isComposing: false } }), false);
});

test("other keys never commit", () => {
    for (const key of ["a", "Tab", "Escape", " ", "NumpadEnter"]) {
        assert.equal(isCommitKey({ key, keyCode: 0, nativeEvent: { isComposing: false } }), false, key);
    }
});
