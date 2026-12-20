// What the shape looks like at every stop of the page.
// Intro, music, clothing, cars and contact come from the prototype. About, the panel and stack are new.
// at: middle of the shape, from -1 to 1 of the screen. fit: the part of the screen width it may fill.
// A tracked stop takes its place and size from its element in the page, so it has no at, size and fit.
// A line passes the text of its neighbours, so the shape only moves up or down there while it is flat.

const toRgb = hex => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
const mix = (a, b, amount) => a + (b - a) * amount
const mixAll = (a, b, amount) => a.map((value, index) => mix(value, b[index], amount))

const intro = {
	name: "intro", form: "sphere", at: [.36, .06], size: 1.12, fit: .5, turn: [0, 0], follow: 1,
	color: { light: "#dcdeda", dark: "#b9bfba" }, material: [0, 0, 0, .15], shadow: .2, floor: -1.35
}
const music = {
	name: "music", form: "wave", at: [0, .18], size: 1.1, fit: 1.1, turn: [.5, 0], follow: 1,
	color: { light: "#3a645c", dark: "#4f8278" }, material: [.6, 0, 0, .1], shadow: 0, floor: -.9, wave: [1, 1]
}
const panel = {
	form: "panel", isTracked: true, turn: [0, 0], follow: 0, color: intro.color,
	material: [0, 0, 1, 0], shadow: 0, floor: -1.2
}

export const stops = [
	intro,
	{ ...intro, name: "about", at: [.74, .3], size: .55, fit: .2 },
	{ ...panel, name: "work-first" },
	{ ...panel, name: "work-last" },
	{
		name: "stack", form: "wave", isTracked: true, isLine: true, turn: [.5, 0], follow: 0, color: music.color,
		material: music.material, shadow: 0, floor: music.floor, wave: [.02, 0]
	},
	music,
	{
		name: "clothing", form: "cloth", at: [-.4, 0], size: 1.18, fit: .42, turn: [0, .3], follow: 1,
		color: { light: "#c9cbc2", dark: "#8f9992" }, material: [0, 1, 0, .4], shadow: 0, floor: -1.5
	},
	{
		name: "cars", form: "car", at: [.08, .14], size: 1.2, fit: .74, turn: [.2, -.42], follow: 1,
		color: { light: "#262c2c", dark: "#46504f" }, material: [1, 0, 0, 0], shadow: .5, floor: -.42
	},
	{
		name: "contact", form: "sphere", at: [.4, 0], size: .13, fit: .5, turn: [0, 0], follow: 1,
		color: { light: "#3f6660", dark: "#79aa9f" }, material: [0, 0, 0, .1], shadow: .2, floor: -1.8
	}
]

// values that change under 800px, merged over the wide ones
const narrow = {
	intro: { at: [.1, .22], size: 1, fit: .78 },
	about: { at: [.5, .55], size: .4, fit: .78 },
	music: { at: [0, .3], size: 1, fit: 1.9 },
	clothing: { at: [0, .24], size: .85, fit: .8 },
	cars: { at: [0, .24], size: 1.2, fit: .88 },
	contact: { at: [0, .1], size: .11, fit: .5 }
}

export function getStop(index, isNarrow) {
	const stop = stops[index]
	return isNarrow ? { ...stop, ...narrow[stop.name] } : stop
}

export function mixStops(a, b, amount, theme) {
	const wave = a.wave && b.wave ? mixAll(a.wave, b.wave, amount) : a.wave ?? b.wave ?? [1, 1]
	return {
		color: mixAll(toRgb(a.color[theme]), toRgb(b.color[theme]), amount),
		material: mixAll(a.material, b.material, amount),
		shadow: mix(a.shadow, b.shadow, amount),
		floor: mix(a.floor, b.floor, amount),
		turn: mixAll(a.turn, b.turn, amount),
		follow: mix(a.follow, b.follow, amount),
		wave
	}
}
