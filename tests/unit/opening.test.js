import { test } from "node:test"
import assert from "node:assert/strict"
import { CLOSE_SECONDS, nextOpening, OPEN_SECONDS, startOpening } from "../../src/shape/opening.js"

test("opens in .8 seconds and closes in .45", () => {
	assert.equal(OPEN_SECONDS, .8)
	assert.equal(CLOSE_SECONDS, .45)
	assert.deepEqual(nextOpening(startOpening, 2, .4, false), { index: 2, amount: .5 })
	assert.deepEqual(nextOpening({ index: 2, amount: .5 }, 2, 1, false), { index: 2, amount: 1 })
	assert.deepEqual(nextOpening({ index: 2, amount: 1 }, null, 1, false), { index: null, amount: 0 })
})

test("keeps its project while closing", () =>
	assert.equal(nextOpening({ index: 2, amount: 1 }, null, .1, false).index, 2))

test("another project waits until the first one is closed", () => {
	assert.equal(nextOpening({ index: 2, amount: 1 }, 0, .1, false).index, 2)
	assert.deepEqual(nextOpening({ index: 2, amount: .1 }, 0, .1, false), startOpening)
	assert.equal(nextOpening(startOpening, 0, .1, false).index, 0)
})

test("goes back from where it is when the visitor changes their mind", () => {
	const halfway = { index: 1, amount: .5 }
	assert.ok(nextOpening(halfway, null, .045, false).amount < .5)
	assert.ok(nextOpening(nextOpening(halfway, null, .045, false), 1, .016, false).amount < .5)
})

test("opens and closes at once without motion", () => {
	assert.deepEqual(nextOpening(startOpening, 1, .016, true), { index: 1, amount: 1 })
	assert.deepEqual(nextOpening({ index: 1, amount: 1 }, null, .016, true), { index: null, amount: 0 })
})

test("stays closed when nothing is open", () =>
	assert.deepEqual(nextOpening(startOpening, null, .016, false), startOpening))
