import { test } from "node:test"
import assert from "node:assert/strict"
import { loudness } from "../../src/shape/sound.js"

test("measures only the asked frequencies", () => {
	const spectrum = new Uint8Array(512)
	spectrum.fill(255, 1, 4)
	assert.equal(loudness(spectrum, 43, 43, 129), 1)
	assert.equal(loudness(spectrum, 43, 3000, 8000), 0)
})

test("averages the bins in the range", () => {
	const spectrum = new Uint8Array(512)
	spectrum.fill(255, 1, 3)
	// bins 1 to 4, two of them full
	assert.equal(loudness(spectrum, 43, 43, 172), .5)
})

test("stays inside the spectrum and ignores the first bin", () => {
	const spectrum = new Uint8Array(8).fill(255)
	spectrum[0] = 0
	assert.equal(loudness(spectrum, 43, 0, 100000), 1)
})
