// The browser draws an image on whole pixels of the screen, so the shape has to do the same to fit exactly.
// ratio: pixels of the screen per CSS pixel
export function snapToPixels({ left, top, width, height }, ratio = devicePixelRatio) {
	const snap = value => Math.round(value * ratio) / ratio
	const [snappedLeft, snappedTop] = [snap(left), snap(top)]
	return { left: snappedLeft, top: snappedTop, width: snap(left + width) - snappedLeft, height: snap(top + height) - snappedTop }
}

// Puts the image of a project on the panel of the shape.
export function createPicture(renderer, media) {
	const image = media.map(item => item.querySelector("img"))
	const video = media.map(item => item.querySelector("video"))
	let shownIndex = null
	let shown = null
	let shownMoment

	// what the visitor sees in the page: the frame of the video, else the image, or null while there is neither
	function getSource(index) {
		if (video[index]?.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return video[index]
		return image[index].complete && image[index].naturalWidth ? image[index] : null
	}

	// Only sends something to the graphics card when there is something new to see.
	// index: the project, or null for none. isTakingOver: the shape comes in the place of the image in this frame, so it
	// has to show the same. After that it keeps its picture, also when the video of the page loads meanwhile.
	return function show(index, isTakingOver) {
		if (index === null) {
			shownIndex = null
			return
		}
		const keepsPicture = index === shownIndex && shown && !isTakingOver
		const source = keepsPicture ? shown : getSource(index)
		// the frame of a video, or the size of the image that the browser chose
		const moment = source?.currentTime ?? source?.currentSrc
		shownIndex = index
		if (source === shown && moment === shownMoment) return
		shown = source
		shownMoment = moment
		renderer.setPicture(source)
	}
}
