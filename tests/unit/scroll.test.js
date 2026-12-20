import { test } from "node:test"
import assert from "node:assert/strict"
import { findProgress, findSegment, isLanded, approach } from "../../src/shape/scroll.js"

const centers = [500, 1500, 3500]

test("progress stays within the stops", () => {
	assert.equal(findProgress(0, centers), 0)
	assert.equal(findProgress(1500, centers), 1)
	assert.equal(findProgress(2500, centers), 1.5)
	assert.equal(findProgress(9000, centers), 2)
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
