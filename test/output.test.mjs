import { test } from "node:test";
import assert from "node:assert/strict";
import { lib } from "./support/lib.mjs";

const { OutputBuffer } = lib("output");

test("without a commit, getOutputs gives the host's value", () => {
    const output = new OutputBuffer(null);
    output.receive("A");
    assert.equal(output.read(), "A");
    output.receive("B");
    assert.equal(output.read(), "B");
});

test("an updateView between the commit and getOutputs does not undo the commit", () => {
    const output = new OutputBuffer(null);
    output.receive("A");
    output.commit("B");
    output.receive("A"); // e.g. a resize, still carrying the old value
    assert.equal(output.read(), "B");
});

test("once read, the host's value wins again", () => {
    const output = new OutputBuffer(null);
    output.receive("A");
    output.commit("B");
    assert.equal(output.read(), "B");
    // A business rule puts A back: the next read must not resend B.
    output.receive("A");
    assert.equal(output.read(), "A");
});

test("a second commit before the read replaces the first", () => {
    const output = new OutputBuffer(null);
    output.receive(1);
    output.commit(2);
    output.commit(3);
    output.receive(1);
    assert.equal(output.read(), 3);
});

test("clearing to null is a commit too", () => {
    const output = new OutputBuffer(null);
    output.receive(5);
    output.commit(null);
    output.receive(5);
    assert.equal(output.read(), null);
});
