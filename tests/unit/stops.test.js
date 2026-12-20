import { test } from "node:test"
import assert from "node:assert/strict"
import { stops, getStop, mixStops } from "../../src/shape/stops.js"

const byName = name => stops.find(stop => stop.name === name)

test("the stops follow the nine stops of the page", () => {
	assert.deepEqual(stops.map(stop => stop.name),
		["intro", "about", "work-first", "work-last", "stack", "music", "clothing", "cars", "contact"])
})

test("a stop without wave takes the wave of the other one", () => {
	const [stack, music, clothing] = ["stack", "music", "clothing"].map(byName)
	assert.deepEqual(mixStops(stack, music, 0, "light").wave, [.02, 0])
	assert.deepEqual(mixStops(music, clothing, .5, "light").wave, [1, 1])
})

test("two stops with a wave mix their waves", () => {
	assert.deepEqual(mixStops(byName("stack"), byName("music"), .5, "light").wave, [.51, .5])
})

test("the look takes the colors of the chosen theme, from 0 to 1", () => {
	const intro = byName("intro")
	assert.deepEqual(mixStops(intro, intro, 0, "light").color, [0xdc / 255, 0xde / 255, 0xda / 255])
	assert.deepEqual(mixStops(intro, intro, 0, "dark").color, [0xb9 / 255, 0xbf / 255, 0xba / 255])
})

test("the look mixes material, shadow, floor, turn and follow", () => {
	const look = mixStops(byName("music"), byName("clothing"), .5, "light")
	assert.deepEqual(look.material, [.3, .5, 0, .25])
	assert.equal(look.shadow, 0)
	assert.equal(look.floor, (-.9 + -1.5) / 2)
	assert.deepEqual(look.turn, [.25, .15])
	assert.equal(look.follow, 1)
})

test("a narrow screen merges its values over the wide ones", () => {
	assert.deepEqual(getStop(0, false).at, [.36, .06])
	assert.deepEqual(getStop(0, true).at, [.1, .22])
	assert.equal(getStop(0, true).fit, .78)
	assert.deepEqual(getStop(0, true).turn, [.45, 0])
	assert.deepEqual(getStop(1, true).at, [.68, .4])
	assert.equal(getStop(1, true).size, .4)
})

test("a tracked stop takes its place from the page", () => {
	for (const name of ["work-first", "work-last", "stack"]) {
		const stop = getStop(stops.findIndex(item => item.name === name), true)
		assert.equal(stop.isTracked, true)
		for (const key of ["at", "size", "fit"]) assert.equal(key in stop, false)
	}
})

test("the globe is there at intro and about and fades out to the other stops", () => {
	const [intro, about, work] = ["intro", "about", "work-first"].map(byName)
	assert.equal(intro.globe, 1)
	assert.equal(about.globe, 1)
	assert.equal(mixStops(intro, about, .5, "light").globe, 1)
	assert.equal(mixStops(about, work, .5, "light").globe, .5)
	for (const name of ["work-first", "work-last", "stack", "music", "clothing", "cars", "contact"])
		assert.equal(byName(name).globe, 0)
})
