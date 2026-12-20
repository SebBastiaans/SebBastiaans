import { test } from "node:test"
import assert from "node:assert/strict"
import { snapToPixels } from "../../src/shape/picture.js"

test("a box goes to the whole pixels of the screen", () => {
	const box = { left: 57.6, top: 251.6, width: 766, height: 395.9 }
	assert.deepEqual(snapToPixels(box, 1), { left: 58, top: 252, width: 766, height: 396 })
	assert.deepEqual(snapToPixels(box, 2), { left: 57.5, top: 251.5, width: 766, height: 396 })
})
