import { test } from "node:test"
import assert from "node:assert/strict"
import { nextQuality } from "../../src/shape/quality.js"

const frames = milliseconds => Array(60).fill(milliseconds)

test("lowers the quality one step when frames are slow", () => {
	assert.equal(nextQuality(1, frames(30)), .75)
	assert.equal(nextQuality(.75, frames(30)), .5)
	assert.equal(nextQuality(.5, frames(30)), .5)
})

test("keeps the quality when it's fast or not measured long enough", () => {
	assert.equal(nextQuality(1, frames(17)), 1)
	assert.equal(nextQuality(1, frames(22)), 1)
	assert.equal(nextQuality(1, frames(30).slice(0, 59)), 1)
})

test("ignores one slow frame", () => {
	assert.equal(nextQuality(1, [...frames(17).slice(1), 400]), 1)
})

test("lowers the quality when most frames are slow", () => {
	assert.equal(nextQuality(1, [...frames(17).slice(0, 29), ...frames(40).slice(0, 31)]), .75)
})
