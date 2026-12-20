import { forms } from "./forms.js"
import { clamp, mix } from "./numbers.js"
import { createRenderer, HALF_HEIGHT } from "./renderer.js"
import { approach, findProgress, findSegment, splitMix } from "./scroll.js"
import { getStop, mixStops, stops } from "./stops.js"

const formIndexes = Object.fromEntries(forms.map(({ name }, index) => [name, index]))
const panelWidth = forms[formIndexes.panel].width

// only the first start may go to the target of the url, a restart never moves the page
let isFirstStart = true

// Connects the page to the renderer. Returns a function that stops the shape and cleans everything up.
// getBands: loudness of the bass, mids and highs from 0 to 1, or null when no music plays.
export function startShape(canvas, { getBands = () => null } = {}) {
	const root = document.documentElement
	const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
	const darkScheme = matchMedia("(prefers-color-scheme: dark)")
	const narrowScreen = matchMedia("(width < 800px)")
	const elements = stops.map(({ name }) => document.querySelector(`[data-stop="${name}"]`))

	// visible first: a hidden canvas has no size
	canvas.hidden = false
	const renderer = tryToCreateRenderer(canvas, narrowScreen.matches)
	if (!renderer) {
		canvas.hidden = true
		return () => {}
	}

	let centers
	let halfWidth
	let frame = 0
	let lastFrame = 0
	// null: the next frame takes the scroll position directly, without playing the forms before it
	let progress = null
	let time = 0
	let wind = 0
	let presence = 0
	let hasMouse = false
	let bands = [0, 0, 0]
	const mouse = { x: 0, y: 0, smoothX: 0, smoothY: 0 }

	function measureStops() {
		centers = elements.map(element => {
			const box = element.getBoundingClientRect()
			return box.top + scrollY + box.height / 2
		})
	}

	function resize() {
		renderer.resize(Math.min(devicePixelRatio, narrowScreen.matches ? 1.75 : 2))
		halfWidth = HALF_HEIGHT * canvas.clientWidth / canvas.clientHeight
		measureStops()
		requestDraw()
	}

	// where the form of a stop is and how big, in the units of the forms
	function getPose(index) {
		const stop = getStop(index, narrowScreen.matches)
		const { width } = forms[formIndexes[stop.form]]
		if (!stop.isTracked) return {
			x: stop.at[0] * halfWidth,
			y: stop.at[1] * HALF_HEIGHT,
			scale: Math.min(stop.size, stop.fit * 2 * halfWidth / width)
		}
		const box = elements[index].getBoundingClientRect()
		return {
			x: ((box.left + box.width / 2) / canvas.clientWidth * 2 - 1) * halfWidth,
			y: (1 - (box.top + box.height / 2) / canvas.clientHeight * 2) * HALF_HEIGHT,
			scale: box.width / canvas.clientWidth * 2 * halfWidth / width,
			panelHeight: stop.form === "panel" ? panelWidth * box.height / box.width : undefined
		}
	}

	function updateMotion(delta, isStill) {
		const oldX = mouse.smoothX
		if (!isStill) {
			time += delta
			mouse.smoothX = approach(mouse.smoothX, mouse.x, delta, 5)
			mouse.smoothY = approach(mouse.smoothY, mouse.y, delta, 5)
			presence = approach(presence, hasMouse ? 1 : 0, delta, 5)
		}
		const speed = delta ? clamp((mouse.smoothX - oldX) / delta * .5, -1, 1) : 0
		wind = approach(wind, speed, delta, 3)

		if (isStill) {
			bands = [.2, .15, 0]
		} else {
			const loudness = getBands() ?? [.14 + .08 * Math.sin(time * .8), .12 + .06 * Math.sin(time * 1.1), 0]
			// up with the beat, down more slowly
			bands = bands.map((value, index) => approach(value, loudness[index], delta, loudness[index] > value ? 28 : 7))
		}
	}

	function createState() {
		const { from, to, mix: whole } = findSegment(progress, stops.length)
		// amount: how far the form is. heightAmount: how far the shape is on its way up or down.
		let amount = whole
		let heightAmount = whole
		if (stops[from].firstStep === "move") [heightAmount, amount] = splitMix(whole)
		if (stops[from].firstStep === "change") [amount, heightAmount] = splitMix(whole)
		const theme = root.dataset.theme ?? (darkScheme.matches ? "dark" : "light")
		const look = mixStops(getStop(from, narrowScreen.matches), getStop(to, narrowScreen.matches), amount, theme)
		const start = getPose(from)
		const end = getPose(to)
		const x = mix(start.x, end.x, amount)
		const y = mix(start.y, end.y, heightAmount)
		const scale = mix(start.scale, end.scale, amount)
		// a stop without a panel takes the height of the other one, between two other forms it isn't used
		const startHeight = start.panelHeight ?? end.panelHeight ?? 0
		const endHeight = end.panelHeight ?? startHeight
		return {
			look,
			from: formIndexes[stops[from].form],
			to: formIndexes[stops[to].form],
			mix: amount,
			offset: [x, y],
			scale,
			rotation: [
				look.turn[0] - mouse.smoothY * .07 * look.follow,
				look.turn[1] + mouse.smoothX * .12 * look.follow
			],
			time,
			bands,
			mouse: [(mouse.smoothX * halfWidth - x) / scale, (mouse.smoothY * HALF_HEIGHT - y) / scale],
			presence,
			wind,
			sweep: Math.sin(time * .35 + .6) * .9 + mouse.smoothX * .3,
			panelHeight: mix(startHeight, endHeight, amount),
			isDark: theme === "dark"
		}
	}

	function draw(now) {
		frame = 0
		const delta = Math.min((now - lastFrame) / 1000, .05)
		lastFrame = now
		const isStill = reducedMotion.matches
		const scrolled = findProgress(scrollY + innerHeight / 2, centers)
		const target = isStill ? Math.round(scrolled) : scrolled
		progress = progress === null || isStill ? target : approach(progress, target, delta, 7)
		updateMotion(delta, isStill)
		renderer.draw(createState())
		canvas.dataset.progress = progress
		canvas.dataset.resting = Math.abs(progress - target) < .004
		if (!isStill) requestDraw()
	}

	function requestDraw() {
		frame ||= requestAnimationFrame(draw)
	}

	const listeners = new AbortController()
	const { signal } = listeners
	const bodySize = new ResizeObserver(() => {
		measureStops()
		requestDraw()
	})

	resize()
	showShape(root)
	measureStops()
	addEventListener("resize", resize, { signal })
	addEventListener("scroll", requestDraw, { signal, passive: true })
	addEventListener("pointermove", event => {
		hasMouse = true
		mouse.x = event.clientX / canvas.clientWidth * 2 - 1
		mouse.y = 1 - event.clientY / canvas.clientHeight * 2
	}, { signal, passive: true })
	document.addEventListener("themechange", requestDraw, { signal })
	darkScheme.addEventListener("change", requestDraw, { signal })
	reducedMotion.addEventListener("change", requestDraw, { signal })
	bodySize.observe(document.body)

	return () => {
		cancelAnimationFrame(frame)
		listeners.abort()
		bodySize.disconnect()
		renderer.destroy()
		canvas.hidden = true
		delete canvas.dataset.progress
		delete canvas.dataset.resting
		keepPlace(() => delete root.dataset.shape)
	}
}

function tryToCreateRenderer(canvas, isNarrow) {
	try {
		return createRenderer(canvas, isNarrow)
	} catch (error) {
		// the page is complete without the shape
		console.error(error)
		return null
	}
}

// Makes room for the shape between the sections
function showShape(root) {
	const target = isFirstStart && document.getElementById(location.hash.slice(1))
	// after a reload the browser goes back to where the visitor was, not to the target
	const isReload = performance.getEntriesByType("navigation")[0]?.type !== "navigate"
	const goesToTarget = target && !isReload && !hasLeft(target)
	if (target && !isReload && !goesToTarget) preventLateJump()
	isFirstStart = false
	keepPlace(() => root.dataset.shape = "running")
	if (goesToTarget) target.scrollIntoView({ behavior: "instant" })
}

// Did the visitor scroll away from the target of the url?
function hasLeft(target) {
	// at the top: some browsers only go to the target after this script
	if (scrollY === 0 && !document.querySelector(":target")) return false
	const end = document.documentElement.scrollHeight - innerHeight
	return Math.abs(scrollY - Math.min(scrollY + target.getBoundingClientRect().top, end)) >= 2
}

// Chromium goes to the target just before the load event, also when the visitor already scrolled away.
// Without a hash there is nothing to go to, so the url gets it back after that.
function preventLateJump() {
	if (document.readyState === "complete") return
	const url = location.href
	history.replaceState(history.state, "", location.pathname + location.search)
	addEventListener("load", () => history.replaceState(history.state, "", url), { once: true })
}

// Runs a change of the layout, while the text the visitor is looking at stays in its place
function keepPlace(change) {
	const sections = [...document.querySelectorAll("section")]
	const section = sections.findLast(item => item.getBoundingClientRect().top <= innerHeight / 2)
	// the first text and not the section itself, which gets space above its text
	const text = section?.firstElementChild
	const isAtTop = scrollY === 0
	const oldTop = text?.getBoundingClientRect().top
	change()
	if (text && !isAtTop) scrollBy({ top: text.getBoundingClientRect().top - oldTop, behavior: "instant" })
}
