import { createBands } from "./equalizer.js"

// How loud the frequencies from `from` to `to` (Hz) are, from 0 to 1. Skips the first bin, which is the constant part.
export function loudness(spectrum, hertzPerBin, from, to) {
	const start = Math.max(1, Math.floor(from / hertzPerBin))
	const end = Math.min(Math.ceil(to / hertzPerBin), spectrum.length - 1)
	if (end < start) return 0
	let total = 0
	for (let bin = start; bin <= end; bin++) total += spectrum[bin]
	return total / (end - start + 1) / 255
}

// dB extra for every octave above the lowest band of the equalizer, see getLevels
const SLOPE_PER_OCTAVE = 1.5

// Connects the song to the button and to the loudness of the shape. songs: the radio group of the songs, if there is one.
// getBands: loudness of the bass, mids and highs, or null when nothing plays.
// getLevels: loudness of every band of the equalizer, or null when nothing plays.
export function createSound(audio, button, songs) {
	const listeners = new AbortController()
	const { signal } = listeners
	let context
	let analyser
	let spectrum
	// the equalizer has its own analyser, with the settings of the first version of the site, see connect()
	let equalizerAnalyser
	let equalizerSpectrum
	// the bands of the equalizer, per number of bands
	const bands = {}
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
			equalizerAnalyser = context.createAnalyser()
			// bins of about 11 Hz, otherwise the lowest bands share one bin and always move the same
			equalizerAnalyser.fftSize = 4096
			// music is mostly between -70 and -25 dB, the default -100 to -30 keeps every bar half up
			equalizerAnalyser.minDecibels = -70
			equalizerAnalyser.maxDecibels = -25
			// less smoothing than the default .8, so the bars react faster
			equalizerAnalyser.smoothingTimeConstant = .5
			equalizerSpectrum = new Uint8Array(equalizerAnalyser.frequencyBinCount)
			analyser.connect(context.destination)
			// last: from here on the sound of the element only comes out through the graph
			const source = context.createMediaElementSource(audio)
			source.connect(analyser)
			source.connect(equalizerAnalyser)
		} catch {
			context?.close()?.catch(() => {})
			context = analyser = equalizerAnalyser = undefined
			hasNoWebAudio = true
		}
	}

	// the chosen song: the one of the radio group, which Music.astro starts with the first one checked
	const getChoices = () => [...(songs?.querySelectorAll("input[type='radio']") ?? [])]

	// Sets the song of the element. The element stays the same, so its connection to the analysers stays too.
	async function choose(input, { keepPlaying }) {
		if (audio.getAttribute("src") === input.dataset.preview) return
		audio.src = input.dataset.preview
		showLabel()
		if (!keepPlaying) return
		try {
			await audio.play()
		} catch {
			// chosen again while it was loading, or the song can't load: the events set the label
		}
		showLabel()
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

	function getLevels(count) {
		if (!equalizerAnalyser || !isPlaying()) return null
		equalizerAnalyser.getByteFrequencyData(equalizerSpectrum)
		const hertzPerBin = context.sampleRate / equalizerAnalyser.fftSize
		const { minDecibels, maxDecibels } = equalizerAnalyser
		bands[count] ??= createBands(count)
		return bands[count].map(({ from, to }) => {
			const level = loudness(equalizerSpectrum, hertzPerBin, from, to)
			// High sounds are much softer than bass in music, so like a real equalizer every octave gets a bit extra.
			// Otherwise the right half hardly moves. Silence stays silent.
			const octaves = Math.log2(from / bands[count][0].from)
			return level && Math.min(1, level + octaves * SLOPE_PER_OCTAVE / (maxDecibels - minDecibels))
		})
	}

	// no point in playing a song to a section nobody sees
	const observer = new IntersectionObserver(([entry]) => entry.isIntersecting || audio.pause())
	observer.observe(audio.closest("section"))

	// emptied: a new src pauses the element without a pause event
	for (const name of ["play", "pause", "ended", "error", "emptied"]) audio.addEventListener(name, showLabel, { signal })

	songs?.addEventListener("change", ({ target }) => choose(target, { keepPlaying: isPlaying() }), { signal })
	// at the end the next song starts, and after the last one it stops
	audio.addEventListener("ended", () => {
		const choices = getChoices()
		const next = choices[choices.findIndex(input => input.checked) + 1]
		if (!next) return
		next.checked = true
		choose(next, { keepPlaying: true })
	}, { signal })
	// the visitor may have chosen before this script ran
	const chosen = getChoices().find(input => input.checked)
	if (chosen) choose(chosen, { keepPlaying: false })
	button.addEventListener("click", toggle, { signal })
	showLabel()
	button.hidden = false

	return {
		toggle,
		getBands,
		getLevels,
		destroy() {
			listeners.abort()
			observer.disconnect()
			context?.close()
		}
	}
}
