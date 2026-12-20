// How loud the frequencies from `from` to `to` (Hz) are, from 0 to 1. Skips the first bin, which is the constant part.
export function loudness(spectrum, hertzPerBin, from, to) {
	const start = Math.max(1, Math.floor(from / hertzPerBin))
	const end = Math.min(Math.ceil(to / hertzPerBin), spectrum.length - 1)
	if (end < start) return 0
	let total = 0
	for (let bin = start; bin <= end; bin++) total += spectrum[bin]
	return total / (end - start + 1) / 255
}

// Connects the song to the button and to the loudness of the shape.
// getBands: loudness of the bass, mids and highs, or null when nothing plays.
export function createSound(audio, button) {
	const listeners = new AbortController()
	const { signal } = listeners
	let context
	let analyser
	let spectrum
	let hasNoWebAudio = false

	// a song that failed to load keeps `paused` false, but it doesn't play
	const isPlaying = () => !audio.paused && !audio.error

	// the word is in its own element: the button also holds the icon, which the page shows by its state
	const label = button.querySelector(".play-label")

	function showLabel() {
		label.textContent = isPlaying() ? "Pause" : "Play"
		button.dataset.playing = isPlaying()
	}

	// An AudioContext may only start after a click, so it is made at the first one.
	// Without Web Audio the song still plays through the audio element, only the shape doesn't hear it.
	function connect() {
		try {
			context = new AudioContext()
			analyser = context.createAnalyser()
			analyser.fftSize = 1024
			analyser.smoothingTimeConstant = .7
			spectrum = new Uint8Array(analyser.frequencyBinCount)
			analyser.connect(context.destination)
			// last: from here on the sound of the element only comes out through the graph
			context.createMediaElementSource(audio).connect(analyser)
		} catch {
			context?.close()?.catch(() => {})
			context = analyser = undefined
			hasNoWebAudio = true
		}
	}

	async function toggle() {
		if (isPlaying()) return audio.pause()
		if (!context && !hasNoWebAudio) connect()
		// after an error the element needs a new start. Playing after the end starts at the beginning by itself.
		if (audio.error) audio.load()
		try {
			// play() is called within the click, as the browser requires
			await Promise.all([audio.play(), context?.resume()])
		} catch {
			// paused again while it was loading, or the song can't load: the events set the label
		}
		showLabel()
	}

	function getBands() {
		if (!analyser || !isPlaying()) return null
		analyser.getByteFrequencyData(spectrum)
		const hertzPerBin = context.sampleRate / analyser.fftSize
		// The song is mastered much louder than the test beat of the prototype, so most of it is close to 1.
		// The bass is raised to the power 6 and the other bands are lowered, to get the loudness and the beat of the test beat.
		return [
			loudness(spectrum, hertzPerBin, 40, 140) ** 6,
			loudness(spectrum, hertzPerBin, 250, 900) * .4,
			loudness(spectrum, hertzPerBin, 3000, 8000) * .15
		]
	}

	// no point in playing a song to a section nobody sees
	const observer = new IntersectionObserver(([entry]) => entry.isIntersecting || audio.pause())
	observer.observe(audio.closest("section"))

	for (const name of ["play", "pause", "ended", "error"]) audio.addEventListener(name, showLabel, { signal })
	button.addEventListener("click", toggle, { signal })
	showLabel()
	button.hidden = false

	return {
		toggle,
		getBands,
		destroy() {
			listeners.abort()
			observer.disconnect()
			context?.close()
		}
	}
}
