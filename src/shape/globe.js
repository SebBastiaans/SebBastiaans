// The globe is the sphere with the map of the land moving over it. This is the math of that, in plain numbers.

// one full turn takes this many seconds
export const TURN_SECONDS = 60
// the longitude in front at the start, so Europe is there
export const START_LONGITUDE = 10
// where the green dot is. The shader has the same place.
export const UTRECHT = { latitude: 52.09, longitude: 5.12 }

// The longitude in front, from -180 to 180, after delta seconds. The earth turns eastwards, so the place in front
// moves to the west.
export function turnGlobe(longitude, delta, speed = 1) {
	const turned = longitude - 360 * delta / TURN_SECONDS * speed
	return ((turned + 180) % 360 + 360) % 360 - 180
}

// Where a place is on the map of the land, both from 0 to 1. The first row of the map is the north.
export function toMapPlace({ latitude, longitude }) {
	return { u: (longitude + 180) / 360, v: (90 - latitude) / 180 }
}

// Is a point inside a circle? Both in pixels. The page asks this, because the canvas lies behind it.
export function isInsideCircle(point, circle) {
	return Math.hypot(point.x - circle.x, point.y - circle.y) <= circle.radius
}
