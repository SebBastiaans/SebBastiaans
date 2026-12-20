import { mix } from "./numbers.js"

// What the shape looks like at every stop of the page.
// Intro, music, clothing, cars and contact come from the prototype. About, the panel and stack are new.
// at: middle of the shape, from -1 to 1 of the screen. fit: the part of the screen width it may fill.
// globe: from 0 to 1, how much of the globe is drawn on the sphere. Only intro and about have it.
// A tracked stop takes its place and size from its element in the page, so it has no at, size and fit.
// movesFirst: on its way to the next stop the shape first moves up or down and then changes its form, so only a thin
// line passes the text there. Without it both happen at the same time.
// passing: on its way to the next stop the shape stays in view next to this text, until the text has gone by.
// The numbers are the parts of the way in which something happens:
// change: the form. widthOut and topOut: from this stop to the place in the middle of the screen, next to the text.
// topIn and widthIn: from there to the next stop. The top goes first on the way in, so the shape is below the text
// before it gets wide. aside: only then it moves next to the text, until then it is as wide as the project.

const toRgb = hex => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
const mixAll = (a, b, amount) => a.map((value, index) => mix(value, b[index], amount))

const intro = {
	name: "intro", form: "sphere", at: [.36, .06], size: 1.12, fit: .5, turn: [.45, 0], follow: 1,
	color: { light: "#dcdeda", dark: "#b9bfba" }, material: [0, 0, 0, .15], shadow: .2, floor: -1.35, globe: 1
}
const music = {
	name: "music", form: "wave", at: [0, .18], size: 1.1, fit: 1.1, turn: [.5, 0], follow: 1,
	color: { light: "#3a645c", dark: "#4f8278" }, material: [.6, 0, 0, .1], shadow: 0, floor: -.9, wave: [1, 1], globe: 0
}
const panel = {
	form: "panel", isTracked: true, turn: [0, 0], follow: 0, color: intro.color,
	material: [0, 0, 1, 0], shadow: 0, floor: -1.2, globe: 0
}

export const stops = [
	intro,
	{ ...intro, name: "about", at: [-.44, 0], size: .8, fit: .4, passing: {
		text: ".work-intro", change: [0, .5], widthOut: [0, .5], topOut: [0, .5], topIn: [.36, .85], widthIn: [.82, 1]
	} },
	{ ...panel, name: "work-first" },
	{ ...panel, name: "work-last", passing: {
		text: ".project:last-child .project-text > *, #stack h2", change: [.3, .7],
		widthOut: [0, .16], topOut: [.1, .32], topIn: [.55, .9], widthIn: [.8, 1]
	} },
	{
		name: "stack", form: "wave", isTracked: true, movesFirst: true, turn: [.5, 0], follow: 0, color: music.color,
		material: music.material, shadow: 0, floor: music.floor, wave: [.02, 0], globe: 0
	},
	music,
	{
		name: "clothing", form: "cloth", at: [-.4, 0], size: 1.18, fit: .42, turn: [0, .3], follow: 1,
		color: { light: "#c9cbc2", dark: "#8f9992" }, material: [0, 1, 0, .4], shadow: 0, floor: -1.5, globe: 0
	},
	{
		name: "cars", form: "car", at: [.08, .14], size: 1.2, fit: .74, turn: [.2, -.42], follow: 1,
		color: { light: "#262c2c", dark: "#46504f" }, material: [1, 0, 0, 0], shadow: .5, floor: -.42, globe: 0
	},
	{
		name: "contact", form: "sphere", at: [.4, 0], size: .13, fit: .5, turn: [0, 0], follow: 1,
		color: { light: "#3f6660", dark: "#79aa9f" }, material: [0, 0, 0, .1], shadow: .2, floor: -1.8, globe: 0
	}
]

// values that change under 800px, merged over the wide ones
const narrow = {
	intro: { at: [.1, .22], size: 1, fit: .78 },
	about: {
		at: [.68, .4], size: .4, fit: .29, passing: {
			text: ".work-intro", change: [.03, .4], widthOut: [.1, .42], topOut: [0, .35], aside: [.36, .78],
			topIn: [.67, 1], widthIn: [.89, 1]
		}
	},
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
		globe: mix(a.globe, b.globe, amount),
		wave
	}
}
