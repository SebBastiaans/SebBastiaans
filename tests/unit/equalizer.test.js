import { test } from "node:test"
import assert from "node:assert/strict"
import { createBands, nextLevels, nextPeaks } from "../../src/shape/equalizer.js"

const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} and not ${expected}`)

// plays a number of seconds in frames of `delta` seconds
const play = (seconds, delta, step, start) => {
	let value = start
	for (let time = 0; time < seconds - 1e-9; time += delta) value = step(value, delta)
	return value
}

test("16 bands follow each other without gaps from 40 to 12000 Hz", () => {
	const bands = createBands(16)
	assert.equal(bands.length, 16)
	near(bands[0].from, 40, "the first band starts")
	near(bands.at(-1).to, 12000, "the last band ends")
	for (let index = 1; index < bands.length; index++) assert.equal(bands[index].from, bands[index - 1].to, `band ${index}`)
})

test("every band is the same number of octaves wide", () => {
	const bands = createBands(16)
	const ratio = bands[0].to / bands[0].from
	for (const [index, { from, to }] of bands.entries()) near(to / from, ratio, `band ${index}`)
	near(ratio ** 16, 12000 / 40, "all bands together")
})

test("a level goes up at once", () => {
	assert.deepEqual(nextLevels([.2, .5], [.9, .6], 1 / 60), [.9, .6])
})

test("a level falls to .9 of its value per 1/60 second, whatever the length of a frame", () => {
	near(nextLevels([.8], [0], 1 / 60)[0], .72, "one frame")
	for (const delta of [1 / 30, 1 / 60, 1 / 144, .05]) {
		near(play(.5, delta, (levels, delta) => nextLevels(levels, [0], delta), [.8])[0], .8 * .9 ** 30, `frames of ${delta}`)
	}
})

test("a level falls no further than the loudness", () => {
	assert.deepEqual(nextLevels([.8], [.75], 1 / 60), [.75])
})

test("a peak goes up with its level", () => {
	assert.deepEqual(nextPeaks([{ value: .2, hold: 0 }], [.7], 1 / 60), [{ value: .7, hold: .4 }])
})

test("a peak stays up .4 seconds and then falls", () => {
	const step = (peaks, delta) => nextPeaks(peaks, [0], delta)
	const start = [{ value: .8, hold: .4 }]
	for (const delta of [1 / 30, 1 / 60, 1 / 144]) {
		assert.equal(play(.39, delta, step, start)[0].value, .8, `still up with frames of ${delta}`)
		assert.ok(play(.5, delta, step, start)[0].value < .8, `falling with frames of ${delta}`)
	}
})

test("a peak falls the same way whatever the length of a frame", () => {
	const step = (peaks, delta) => nextPeaks(peaks, [0], delta)
	const start = [{ value: .8, hold: .4 }]
	const values = [1 / 30, 1 / 60, 1 / 144].map(delta => play(.5, delta, step, start)[0].value)
	for (const value of values) near(value, values[0], "after .5 seconds")
})

test("a peak is never below its level", () => {
	let peaks = [{ value: 0, hold: 0 }]
	let levels = [0]
	for (let frame = 0; frame < 600; frame++) {
		const loudness = [frame % 50 < 5 ? .9 : .1 + .05 * Math.sin(frame)]
		levels = nextLevels(levels, loudness, 1 / 60)
		peaks = nextPeaks(peaks, levels, 1 / 60)
		assert.ok(peaks[0].value >= levels[0], `frame ${frame}: ${peaks[0].value} below ${levels[0]}`)
	}
})
