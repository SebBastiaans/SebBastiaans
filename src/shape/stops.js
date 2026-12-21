import { GROUND } from "./model.js"
import { mix } from "./numbers.js"

// What the shape looks like at every stop of the page.
// Intro, music, clothing and cars come from the prototype. About, work and stack are new.
// at: middle of the shape, from -1 to 1 of the screen. fit: the part of the screen width it may fill.
// globe: from 0 to 1, how much of the globe is drawn on the sphere. Only intro and about have it.
// A tracked stop takes its place and size from an element in the page, so it has no at, size and fit. It is the element
// of the stop, or the one in `element`.
// clear: the element of the text above which the shape stays at rest, also on a low screen.
// movesFirst: on its way to the next stop the shape first moves up or down and then changes its form, so only a thin
// line passes the text there. Without it both happen at the same time. Instead of true it can be the part of the way in
// which the height changes, then it waits until the text below the line has gone by: the form still changes in the second half.
// passing: on its way to the next stop the shape stays in view next to this text, until the text has gone by.
// falling: on its way to the next stop the shape falls like water next to this text, onto the line of the next stop. See
// fall.js. aside: the part of the way in which it goes to the free space next to the text, and becomes as wide as that.
// The numbers are the parts of the way in which something happens:
// change: the form. aside: the place from left to right and the width, to the free space next to the text.
// middle: the height, to the middle of the screen. down: the height, to the next stop. home: from the free space to the
// place and width of the next stop, when the shape is past the text. arrive: until then the shape stays in view while the
// next stop is still below the screen, after that it is at its real height.

const toRgb = hex => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
const mixAll = (a, b, amount) => a.map((value, index) => mix(value, b[index], amount))

const intro = {
	name: "intro", form: "sphere", at: [.36, .06], size: 1.12, fit: .5, turn: [.45, 0], follow: 1,
	color: { light: "#dcdeda", dark: "#b9bfba" }, material: [0, 0, 0, .15], shadow: .2, floor: -1.35, globe: 1
}
const music = {
	name: "music", form: "music", clear: "#interests", at: [0, .3], size: 1.1, fit: 1.1, turn: [.5, 0], follow: 1,
	color: intro.color, material: [.6, 0, 0, .1], shadow: 0, floor: -.9, wave: [1, 1], globe: 0
}

// what the blob becomes when a project opens: flat, without light on it, so it looks the same as the image of the page.
// Without an image it has its own color, which is also the background of .project-media in global.css.
export const panel = {
	form: "panel", turn: [0, 0], follow: 0, color: intro.color, material: [0, 0, 1, 0], shadow: 0, floor: intro.floor, globe: 0
}

const car = {
	form: "car", turn: [.2, -.42], follow: 1, color: { light: "#262c2c", dark: "#46504f" }, material: [1, 0, 0, 0],
	shadow: .5, floor: -.42, globe: 0
}

const clothing = {
	name: "clothing", form: "cloth", at: [-.4, 0], size: 1.18, fit: .42, turn: [0, .3], follow: 1,
	color: { light: "#c9cbc2", dark: "#8f9992" }, material: [0, 1, 0, .4], shadow: 0, floor: -1.5, globe: 0
}

// What Cars and Contact are instead when the real car is there: the fabric of Clothing has fallen over it as a cover,
// with its color and weave, on the ground of the real tyres. See model.js.
export const covered = { form: "cover", color: clothing.color, material: clothing.material, floor: GROUND }

export const stops = [
	intro,
	{ ...intro, name: "about", at: [-.44, 0], size: .8, fit: .4, passing: {
		text: ".work-intro", change: [.6, 1], aside: [.06, .5], middle: [0, .4], down: [.5, .9], arrive: [.78, 1], home: [.85, 1]
	} },
	{
		name: "work", form: "branches", isTracked: true, element: ".blob", turn: [0, 0], follow: 0, color: intro.color,
		material: intro.material, shadow: 0, floor: intro.floor, globe: 0, falling: { text: ".work-more, #stack h2", aside: [0, .3] }
	},
	{
		name: "stack", form: "wave", isTracked: true, movesFirst: [.6, 1], turn: [.5, 0], follow: 0, color: { light: "#3a645c", dark: "#4f8278" },
		material: music.material, shadow: 0, floor: music.floor, wave: [.02, 0], globe: 0
	},
	music,
	clothing,
	{ ...car, name: "cars", at: [.08, .24], size: 1.2, fit: .74 },
	// no place: the car has left between Cars and Contact, see burnout.js
	{ ...car, name: "contact" }
]

// values that change under 800px, merged over the wide ones
const narrow = {
	intro: { at: [.1, .22], size: 1, fit: .78 },
	about: {
		at: [.68, .4], size: .4, fit: .29, passing: {
			text: ".work-intro", change: [.6, 1], aside: [0, .4], middle: [0, .4], down: [.45, .85], arrive: [.7, .9], home: [.82, 1]
		}
	},
	// the names of the projects are below the blob, it has to go aside before they reach it
	work: { falling: { text: ".work-more, #stack h2", aside: [0, .05] } },
	music: { at: [0, .3], size: 1, fit: 1.9 },
	// the text is as wide as the screen and rises through the place of the cloth, so the cloth goes aside and gets small
	// when the text comes near (dodges), and stays there until the text has gone, and then becomes the cover over the car. Cloth and car are at the same height, so the height
	// has no part of its own: middle, down and arrive are the very end of the way.
	clothing: {
		at: [0, .24], size: .85, fit: .8, passing: {
			text: "#clothing h3, #clothing p", change: [.6, 1], tucks: true, home: [.6, .95]
		}
	},
	cars: { at: [0, .24], size: 1.2, fit: .88 }
}

// values that change on a very low screen, a phone on its side: there the back of the car and the smoke would touch the
// text of Cars, which is right below them
const low = {
	cars: { at: [.12, .42], size: 1 }
}

// isCovered: the real car is there, and Cars and Contact are the cover over it
export function getStop(index, isNarrow, isLow = false, isCovered = false) {
	const stop = stops[index]
	const isCar = stop.form === "car"
	return { ...stop, ...(isNarrow && narrow[stop.name]), ...(isLow && low[stop.name]), ...(isCar && isCovered && covered) }
}

// turned: how far the turn is, when it isn't as far as the rest
export function mixStops(a, b, amount, theme, turned = amount) {
	const wave = a.wave && b.wave ? mixAll(a.wave, b.wave, amount) : a.wave ?? b.wave ?? [1, 1]
	return {
		color: mixAll(toRgb(a.color[theme]), toRgb(b.color[theme]), amount),
		material: mixAll(a.material, b.material, amount),
		shadow: mix(a.shadow, b.shadow, amount),
		floor: mix(a.floor, b.floor, amount),
		turn: mixAll(a.turn, b.turn, turned),
		follow: mix(a.follow, b.follow, amount),
		globe: mix(a.globe, b.globe, amount),
		wave
	}
}
