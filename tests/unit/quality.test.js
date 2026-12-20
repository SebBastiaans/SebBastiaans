import { test } from "node:test"
import assert from "node:assert/strict"
import { nextQuality, startQuality } from "../../src/shape/quality.js"

const frames = milliseconds => Array(60).fill(milliseconds)
const qualityAfter = (state, ...measurements) => measurements.reduce(nextQuality, state)

test("lowers the quality one step when frames are slow", () => {
	assert.equal(nextQuality(startQuality, frames(30)).quality, .75)
	assert.equal(qualityAfter(startQuality, frames(60), frames(45)).quality, .5)
	// already at the lowest
	assert.equal(qualityAfter(startQuality, frames(90), frames(60), frames(40)).quality, .5)
	assert.equal(nextQuality({ quality: .5, baseline: null, isFixed: false }, frames(30)).quality, .5)
})

test("keeps the quality when it's fast or not measured long enough", () => {
	assert.equal(nextQuality(startQuality, frames(17)).quality, 1)
	assert.equal(nextQuality(startQuality, frames(22)).quality, 1)
	assert.equal(nextQuality(startQuality, frames(30).slice(0, 59)), startQuality)
})

test("ignores one slow frame", () => {
	assert.equal(nextQuality(startQuality, [...frames(17).slice(1), 400]).quality, 1)
})

test("lowers the quality when most frames are slow", () => {
	assert.equal(nextQuality(startQuality, [...frames(17).slice(0, 29), ...frames(40).slice(0, 31)]).quality, .75)
})

test("undoes a step that gains nothing, and keeps the quality for the visit", () => {
	// a screen of 30 Hz is 30 ms at any resolution
	const undone = qualityAfter(startQuality, frames(30), frames(30))
	assert.equal(undone.quality, 1)
	assert.equal(undone.isFixed, true)
	assert.equal(qualityAfter(undone, frames(30), frames(30), frames(80)).quality, 1)
})

test("undoes a step that gains less than 10%", () => {
	assert.equal(qualityAfter(startQuality, frames(30), frames(28)).quality, 1)
})

test("keeps a step that gains enough", () => {
	const lowered = qualityAfter(startQuality, frames(30), frames(20))
	assert.equal(lowered.quality, .75)
	assert.equal(lowered.isFixed, false)
})

test("steps down again when the frames are faster but still slow", () => {
	assert.equal(qualityAfter(startQuality, frames(60), frames(45)).quality, .5)
})

test("undoes the second step when it gains nothing", () => {
	const undone = qualityAfter(startQuality, frames(60), frames(45), frames(45))
	assert.equal(undone.quality, .75)
	assert.equal(undone.isFixed, true)
})
