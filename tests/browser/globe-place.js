import { getStop } from "../../src/shape/stops.js"
import { DISTANCE, HALF_HEIGHT } from "../../src/shape/camera.js"

// where the globe is at a stop: its middle and size in the units of the forms, and the size of the screen
export const getGlobePlace = (page, index = 0) => {
	const { width, height } = page.viewportSize()
	const stop = getStop(index, width < 800)
	const halfWidth = HALF_HEIGHT * width / height
	return {
		stop, width, height, halfWidth,
		scale: Math.min(stop.size, stop.fit * halfWidth),
		center: [stop.at[0] * halfWidth, stop.at[1] * HALF_HEIGHT]
	}
}

// the circle of the globe on the screen at a stop, in pixels, as the page sees it: a ball in perspective is a bit wider
export const getGlobeOnScreen = (page, index = 0) => {
	const { stop, width, height, scale } = getGlobePlace(page, index)
	const radius = scale * DISTANCE / Math.sqrt(DISTANCE ** 2 - scale ** 2)
	return {
		x: (1 + stop.at[0]) / 2 * width,
		y: (1 - stop.at[1]) / 2 * height,
		radius: radius / HALF_HEIGHT * height / 2
	}
}
