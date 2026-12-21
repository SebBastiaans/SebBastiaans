import { test } from "node:test"
import assert from "node:assert/strict"
import { stops, getStop, mixStops } from "../../src/shape/stops.js"

const byName = name => stops.find(stop => stop.name === name)

test("the stops follow the eight stops of the page", () => {
	assert.deepEqual(stops.map(stop => stop.name),
		["intro", "about", "work", "stack", "music", "clothing", "cars", "contact"])
})

test("a stop without wave takes the wave of the other one", () => {
	const [stack, music, clothing] = ["stack", "music", "clothing"].map(byName)
	assert.deepEqual(mixStops(stack, music, 0, "light").wave, [.02, 0])
	assert.deepEqual(mixStops(music, clothing, .5, "light").wave, [1, 1])
})

test("two stops with a wave mix their waves", () => {
	assert.deepEqual(mixStops(byName("stack"), byName("music"), .5, "light").wave, [.51, .5])
})

test("Music has the neutral color of Work, not the accent", () => {
	const accent = { light: "#3a645c", dark: "#4f8278" }
	assert.deepEqual(byName("music").color, byName("work").color)
	for (const theme of ["light", "dark"]) assert.notEqual(byName("music").color[theme], accent[theme], theme)
})

test("Tech stack has the neutral color of Work, not the accent, so the water stays white", () => {
	const accent = { light: "#3a645c", dark: "#4f8278" }
	assert.deepEqual(byName("stack").color, byName("work").color)
	for (const theme of ["light", "dark"]) assert.notEqual(byName("stack").color[theme], accent[theme], theme)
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
	for (const name of ["work", "stack"]) {
		const stop = getStop(stops.findIndex(item => item.name === name), true)
		assert.equal(stop.isTracked, true)
		for (const key of ["at", "size", "fit"]) assert.equal(key in stop, false)
	}
})

test("the globe is there at intro and about and fades out to the other stops", () => {
	const [intro, about, work] = ["intro", "about", "work"].map(byName)
	assert.equal(intro.globe, 1)
	assert.equal(about.globe, 1)
	assert.equal(mixStops(intro, about, .5, "light").globe, 1)
	assert.equal(mixStops(about, work, .5, "light").globe, .5)
	for (const name of ["work", "stack", "music", "clothing", "cars", "contact"])
		assert.equal(byName(name).globe, 0)
})

test("contact is the car without a place of its own", () => {
	const [cars, contact] = ["cars", "contact"].map(byName)
	for (const isNarrow of [false, true]) {
		const stop = getStop(stops.indexOf(contact), isNarrow)
		assert.equal(stop.form, "car")
		for (const key of ["at", "size", "fit"]) assert.equal(key in stop, false)
	}
	assert.deepEqual(mixStops(cars, contact, .5, "dark"), mixStops(cars, cars, 0, "dark"))
})

test("with the real car, Cars and Contact are the cover in the fabric of Clothing, on the ground of the real tyres", () => {
	const index = stops.findIndex(({ name }) => name === "cars")
	const clothing = stops.find(({ name }) => name === "clothing")
	for (const isNarrow of [false, true]) for (const at of [index, index + 1]) {
		const plain = getStop(at, isNarrow)
		const stop = getStop(at, isNarrow, false, true)
		assert.equal(stop.form, "cover")
		assert.deepEqual(stop.color, clothing.color)
		assert.deepEqual(stop.material, clothing.material)
		assert.ok(Math.abs(stop.floor - -.580565) < 1e-6)
		// in the same place and turn as the car of the formula
		assert.deepEqual([stop.at, stop.size, stop.fit, stop.turn, stop.shadow], [plain.at, plain.size, plain.fit, plain.turn, plain.shadow])
	}
	assert.equal(getStop(index - 1, false, false, true).form, "cloth")
})
