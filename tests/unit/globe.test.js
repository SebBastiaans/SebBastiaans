import { test } from "node:test"
import assert from "node:assert/strict"
import { START_LONGITUDE, TURN_SECONDS, UTRECHT, isInsideCircle, toMapPlace, turnGlobe } from "../../src/shape/globe.js"

test("the globe turns once in 60 seconds, eastwards", () => {
	assert.equal(TURN_SECONDS, 60)
	// eastwards: the place in front moves to the west
	assert.equal(turnGlobe(10, 15), -80)
	assert.ok(Math.abs(turnGlobe(10, 60) - 10) < 1e-9)
})

test("a faster speed turns it further", () => assert.equal(turnGlobe(10, 15, 2), -170))

test("the longitude stays from -180 to 180", () => {
	assert.equal(turnGlobe(-170, 15), 100)
	assert.equal(turnGlobe(START_LONGITUDE, 0), START_LONGITUDE)
})

test("Utrecht is at its place on the map", () => {
	const { u, v } = toMapPlace(UTRECHT)
	assert.ok(Math.abs(u - .5142) < .001)
	assert.ok(Math.abs(v - .2106) < .001)
})

test("the corners of the map are the corners of the world", () => {
	assert.deepEqual(toMapPlace({ latitude: 90, longitude: -180 }), { u: 0, v: 0 })
	assert.deepEqual(toMapPlace({ latitude: -90, longitude: 180 }), { u: 1, v: 1 })
})

test("the edge and the middle are inside the circle, the corner of its square is not", () => {
	const circle = { x: 100, y: 50, radius: 40 }
	assert.equal(isInsideCircle({ x: 100, y: 50 }, circle), true)
	assert.equal(isInsideCircle({ x: 140, y: 50 }, circle), true)
	assert.equal(isInsideCircle({ x: 100, y: 10 }, circle), true)
	assert.equal(isInsideCircle({ x: 140, y: 90 }, circle), false)
	assert.equal(isInsideCircle({ x: 141, y: 50 }, circle), false)
})
