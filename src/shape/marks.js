import { getBackWheels, getMarkMoments, getMarkWidth } from "./burnout.js"
import { rotate, toScreen } from "./camera.js"
import { clamp, mix } from "./numbers.js"

// How round the end under a wheel is: the distance to that end and the width there, as parts of the width of a tyre
const END = [[.5, .95], [.35, .8], [.2, .6], [.08, .35], [0, 0]]

// The marks of the tyres in the page, as two ribbons that grow with the burnout.
export function createMarks(element) {
	const paths = [...element.querySelectorAll("path")]
	const rubber = element.querySelector("linearGradient")
	// what they were drawn for
	let drawn = ""

	// Both edges of a mark on the screen, along the places of one wheel on the ground. They are right above and below the
	// middle of the mark, so nothing sticks out past its end.
	// tyreWidth: of the car that makes the marks
	function getRibbon(places, widths, project, tyreWidth) {
		const points = places.map(([x, y, z], index) => ({ x, y, z, width: widths[index] }))
		const end = points.at(-1)
		// a wheel only goes to the right, so there is one point for every x
		const getPoint = x => {
			const index = Math.max(1, points.findIndex(point => point.x >= x))
			const [before, after] = [points[index - 1], points[index]]
			const part = clamp((x - before.x) / (after.x - before.x), 0, 1)
			return { x: mix(before.x, after.x, part), y: end.y, z: mix(before.z, after.z, part), width: mix(before.width, after.width, part) }
		}
		const ribbon = points.filter(({ x }) => x < end.x - END[0][0] * tyreWidth)
		for (const [distance, width] of END) {
			const point = getPoint(end.x - distance * tyreWidth)
			ribbon.push({ ...point, width: point.width * width })
		}
		const getEdge = side => ribbon.map(({ x, y, z, width }) => {
			return { x: project([x, y, z]).x, y: project([x, y, z + side * width * tyreWidth / 2]).y }
		})
		return [...getEdge(-1), ...getEdge(1).reverse()]
	}

	// pose, ground, reach and chassis: see getCar() in burnout.js. width and height: the size of the canvas in pixels. The marks are
	// in the section that stays in its place, so their pixels are the ones of the screen during the hold.
	function draw(amount, { pose: { x, y, scale }, ground, reach, chassis }, { width, height }) {
		const key = [amount, width, height, chassis.ground].join()
		if (key === drawn) return
		drawn = key
		const moments = getMarkMoments(amount)
		if (!moments.length) return paths.forEach(path => path.removeAttribute("d"))
		const project = place => {
			const [placeX, placeY, placeZ] = rotate(ground, place).map(value => value * scale)
			return toScreen([x + placeX, y + placeY, placeZ], { width, height })
		}
		const wheels = moments.map(moment => getBackWheels(moment, chassis, reach))
		const widths = moments.map(getMarkWidth)
		paths.forEach((path, side) => {
			const points = getRibbon(wheels.map(places => places[side]), widths, project, chassis.tyreWidth)
			path.setAttribute("d", `M${points.map(point => `${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join("L")}Z`)
		})
		// the rubber gets thinner from where the wheels spun to the edge of the screen
		rubber.setAttribute("x1", Math.min(...wheels[0].map(place => project(place).x)))
		rubber.setAttribute("x2", width)
	}

	// With the car the marks stay in their place on the screen until the burnout is done, also when the section is already
	// moving: a visitor who scrolls up fast is ahead of the car.
	function hold(isHeld) {
		element.style.position = isHeld ? "fixed" : ""
	}

	function clear() {
		for (const path of paths) path.removeAttribute("d")
		hold(false)
	}

	return { draw, hold, clear }
}
