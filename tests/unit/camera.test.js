import { test } from "node:test"
import assert from "node:assert/strict"
import { createRotation, HALF_HEIGHT, rotate, toScreen } from "../../src/shape/camera.js"

const screen = { width: 1000, height: 500 }
const assertClose = (actual, expected) => actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-9, `${actual} and not ${expected}`))

test("the middle and the edges of the view are the middle and the edges of the screen", () => {
	assert.deepEqual(toScreen([0, 0, 0], screen), { x: 500, y: 250 })
	assert.deepEqual(toScreen([HALF_HEIGHT * 2, HALF_HEIGHT, 0], screen), { x: 1000, y: 0 })
})

test("what is nearer to the camera is further from the middle of the screen", () => {
	// halfway to the camera everything is twice as big
	assert.ok(Math.abs(toScreen([HALF_HEIGHT / 2, 0, 3], screen).x - 750) < 1e-9)
})

test("turns around the vertical line first, then leans to the camera", () => {
	assertClose(rotate(createRotation(0, Math.PI / 2), [1, 0, 0]), [0, 0, -1])
	assertClose(rotate(createRotation(Math.PI / 2, 0), [0, 1, 0]), [0, 0, 1])
	assertClose(rotate(createRotation(Math.PI / 2, Math.PI / 2), [1, 0, 0]), [0, 1, 0])
})

test("the nose goes up before anything else turns", () => {
	assertClose(rotate(createRotation(0, 0, Math.PI / 2), [1, 0, 0]), [0, 1, 0])
	assertClose(rotate(createRotation(0, Math.PI / 2, Math.PI / 2), [0, 1, 0]), [0, 0, 1])
})
