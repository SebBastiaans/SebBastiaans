import { test } from "node:test"
import assert from "node:assert/strict"
import { findProgress, findPart, findSegment, isLanded, approach, splitMix } from "../../src/shape/scroll.js"

const centers = [500, 1500, 3500]

test("progress stays within the stops", () => {
	assert.equal(findProgress(0, centers), 0)
	assert.equal(findProgress(1500, centers), 1)
	assert.equal(findProgress(2500, centers), 1.5)
	assert.equal(findProgress(9000, centers), 2)
})

test("two stops at the same place still give a number", () => {
	assert.equal(findProgress(500, [500, 500, 900]), 0)
	assert.equal(findProgress(700, [500, 500, 900]), 1.5)
	assert.equal(findProgress(900, [500, 900, 900]), 1)
	assert.equal(findProgress(1000, [500, 900, 900]), 2)
})

test("the shape rests around a stop and changes in between", () => {
	assert.deepEqual(findSegment(1.2, 3), { from: 1, to: 2, mix: 0 })
	assert.equal(findSegment(1.5, 3).mix, .5)
	assert.equal(findSegment(1.8, 3).mix, 1)
	assert.deepEqual(findSegment(2, 3), { from: 1, to: 2, mix: 1 })
})

test("landed from just before the first to just after the last project", () => {
	assert.deepEqual([1.7, 1.8, 2.5, 3.2, 3.3].map(value => isLanded(value, 2, 3)), [false, true, true, true, false])
})

test("approach moves toward the target and never past it", () => {
	assert.equal(approach(0, 10, 0, 7), 0)
	assert.equal(approach(0, 10, 1, 7), 10 * (1 - Math.exp(-7)))
	assert.ok(approach(0, 10, 100, 7) <= 10)
	assert.ok(approach(10, 0, 1, 7) < 10)
})

test("a split mix finishes its first part before the second one starts", () => {
	assert.deepEqual(splitMix(0), [0, 0])
	assert.deepEqual(splitMix(.25), [.5, 0])
	assert.deepEqual(splitMix(.5), [1, 0])
	assert.deepEqual(splitMix(.75), [1, .5])
	assert.deepEqual(splitMix(1), [1, 1])
})

test("a part of a change waits, happens and is done", () => {
	assert.equal(findPart(.2, [.2, .6]), 0)
	assert.equal(findPart(.5, [.25, .75]), .5)
	assert.equal(findPart(.6, [.2, .6]), 1)
	assert.equal(findPart(1, [.2, .6]), 1)
})
