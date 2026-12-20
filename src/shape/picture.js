// a playing video is sent at most this many times per second, the screen often draws more frames than the video has
const VIDEO_FRAMES = 30

// Puts the image of a project on the panel of the shape.
// getSource looks at the page every time: an image that loads later or never, and a video that plays, need nothing extra.
export function createPicture(renderer, media) {
	const image = media.map(item => item.querySelector("img"))
	const video = media.map(item => item.querySelector("video"))
	let shown = null
	let shownMoment

	// what the visitor sees in the page: the frame of the video, else the image, or null while there is neither
	function getSource(index) {
		if (video[index]?.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return video[index]
		return image[index].complete && image[index].naturalWidth ? image[index] : null
	}

	// changes when the source has something new to show
	function getMoment(source) {
		if (!(source instanceof HTMLVideoElement)) return source?.currentSrc
		return source.paused ? source.currentTime : Math.floor(source.currentTime * VIDEO_FRAMES)
	}

	// only sends something to the graphics card when there is something new to see
	return function show(index) {
		const source = getSource(index)
		const moment = getMoment(source)
		if (source === shown && moment === shownMoment) return
		shown = source
		shownMoment = moment
		renderer.setPicture(source)
	}
}
