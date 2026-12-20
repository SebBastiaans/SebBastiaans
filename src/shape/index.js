import { forms } from "./forms.js"
import { isInsideCircle, START_LONGITUDE, turnGlobe } from "./globe.js"
import landUrl from "../assets/land.png?url"
import { clamp, mix } from "./numbers.js"
import { createPicture } from "./picture.js"
import { MEASURED_FRAMES, nextQuality, startQuality } from "./quality.js"
import { createRenderer, DISTANCE, HALF_HEIGHT } from "./renderer.js"
import { approach, findProgress, findPart, findSegment, isLanded, REST, splitMix } from "./scroll.js"
import { getStop, mixStops, stops } from "./stops.js"

const formIndexes = Object.fromEntries(forms.map(({ name }, index) => [name, index]))
const panelWidth = forms[formIndexes.panel].width
const [firstProject, lastProject] = ["work-first", "work-last"].map(name => stops.findIndex(stop => stop.name === name))
// in pixels, between the shape and the text it passes
const GUTTER = 24
// while it passes text, a panel is at most this part of the screen high
const PASSING_HEIGHT = .55
// on a narrow screen the panel may be this much wider than the space next to the text, the rest is off the screen
const PASSING_OVERFLOW = 1.2
// at least this part of the shape stays above the bottom of the screen
const IN_VIEW = .63
// just before the landing, as a part of the way: from here on the shape moves exactly along with the page
const ARRIVAL = REST + .015

// the cyberpunk look comes and goes in this many seconds, and the glitch at its start takes this long
const CYBER_SECONDS = .4
const GLITCH_SECONDS = .25

// the map of the land, loaded once. It resolves to null when it can't be loaded: the globe is a plain sphere then.
let land

function loadLand() {
	land ??= new Promise(resolve => {
		const image = new Image()
		image.onload = () => resolve(image)
		image.onerror = () => resolve(null)
		image.src = landUrl
	})
	return land
}

// only the first start may go to the target of the url, a restart never moves the page
let isFirstStart = true

// frames longer than this, in milliseconds, are no measure of the speed: the visitor was away or the page was busy
const LONGEST_FRAME = 100

// Connects the page to the renderer. Returns a function that stops the shape and cleans everything up.
// When the browser takes the graphics context away, the shape stops and leaves the page complete. When the context
// comes back, it starts again at the same progress and the same quality.
// getBands: loudness of the bass, mids and highs from 0 to 1, or null when no music plays.
export function startShape(canvas, options = {}) {
	// one for the whole visit: a restart keeps what the speed of the screen has taught
	const speed = { state: startQuality }
	// the longitude in front of the globe: a restart continues where the globe was
	const globe = { longitude: START_LONGITUDE }
	// the cyberpunk look: pressed is the button, value from 0 to 1 is how far the look is, glitch goes from 1 to 0 at the start
	const cyber = { isPressed: false, value: 0, glitch: 0 }
	let running = start(canvas, options, speed, globe, cyber)
	let savedProgress = null
	let savedPlace
	const listeners = new AbortController()
	const { signal } = listeners
	canvas.addEventListener("webglcontextlost", event => {
		// without this the context never comes back
		event.preventDefault()
		savedProgress = running?.getProgress() ?? savedProgress
		savedPlace = running?.stop() ?? savedPlace
		running = null
	}, { signal })
	canvas.addEventListener("webglcontextrestored", () => {
		if (running) return
		// when the visitor has scrolled meanwhile, the shape starts at the place the page is at now
		const hasScrolled = !savedPlace || hasScrolledSince(savedPlace)
		running = start(canvas, options, speed, globe, cyber, hasScrolled ? null : savedProgress, savedPlace)
	}, { signal })
	return () => {
		listeners.abort()
		running?.stop()
		running = null
	}
}

// Starts one run of the shape: one loop, one renderer, its own listeners.
// startProgress: the progress to continue from, or null to take the scroll position.
// startPlace: what stop() returned of an earlier run, to put the page back exactly.
function start(canvas, { getBands = () => null }, speed, globe, cyber, startProgress = null, startPlace) {
	const root = document.documentElement
	const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
	const darkScheme = matchMedia("(prefers-color-scheme: dark)")
	const narrowScreen = matchMedia("(width < 800px)")
	const elements = stops.map(({ name }) => document.querySelector(`[data-stop="${name}"]`))
	const myWorld = document.querySelector(".my-world")

	// visible first: a hidden canvas has no size
	canvas.hidden = false
	const renderer = tryToCreateRenderer(canvas, narrowScreen.matches)
	if (!renderer) {
		canvas.hidden = true
		return { stop: () => startPlace, getProgress: () => startProgress }
	}

	const passedTexts = stops.map(({ passing }) => passing && [...document.querySelectorAll(passing.text)])
	const showPicture = createPicture(renderer, [elements[firstProject], elements[lastProject]])

	let centers
	let halfWidth
	let frame = 0
	let lastFrame = 0
	// null: the next frame takes the scroll position directly, without playing the forms before it
	let progress = startProgress
	let frameTimes = []
	// the previous frame was drawn too, so the time between the two is the time of a frame
	let followsDrawnFrame = false
	let time = 0
	let wind = 0
	let presence = 0
	let hasMouse = false
	let bands = [0, 0, 0]
	const mouse = { x: 0, y: 0, smoothX: 0, smoothY: 0 }
	// where the mouse is on the screen in pixels, or null when it isn't there or is no mouse
	let pointer = null
	// the circle of the globe on the screen, only while the form is still completely the sphere
	let circle = null
	let cyberTarget = 0

	function measureStops() {
		centers = elements.map(element => {
			const box = element.getBoundingClientRect()
			return box.top + scrollY + box.height / 2
		})
	}

	// the circle of a sphere on the screen, in pixels. In perspective it is a bit wider than the ball itself.
	function toCircle({ x, y, scale }) {
		const radius = scale * DISTANCE / Math.sqrt(DISTANCE ** 2 - scale ** 2)
		return {
			x: (x / halfWidth + 1) / 2 * canvas.clientWidth,
			y: (1 - y / HALF_HEIGHT) / 2 * canvas.clientHeight,
			radius: radius / HALF_HEIGHT * canvas.clientHeight / 2
		}
	}

	// the button is just below the globe of the intro, which the page has at the top
	function placeButton() {
		const { x, y, radius } = toCircle(getPose(0))
		myWorld.style.setProperty("--globe-x", `${x}px`)
		myWorld.style.setProperty("--globe-bottom", `${y + radius}px`)
	}

	function resize() {
		renderer.resize(Math.min(devicePixelRatio, narrowScreen.matches ? 1.75 : 2) * speed.state.quality)
		halfWidth = HALF_HEIGHT * canvas.clientWidth / canvas.clientHeight
		measureStops()
		placeButton()
		requestDraw()
	}

	// from a box on the screen in pixels to a place and size in the units of the forms
	function toPose({ left, top, width, height }, form) {
		return {
			x: ((left + width / 2) / canvas.clientWidth * 2 - 1) * halfWidth,
			y: (1 - (top + height / 2) / canvas.clientHeight * 2) * HALF_HEIGHT,
			scale: width / canvas.clientWidth * 2 * halfWidth / forms[formIndexes[form]].width,
			panelHeight: form === "panel" ? panelWidth * height / width : undefined
		}
	}

	// where the form of a stop is and how big, in the units of the forms
	function getPose(index) {
		const stop = getStop(index, narrowScreen.matches)
		if (stop.isTracked) return toPose(snapToPixels(elements[index].getBoundingClientRect()), stop.form)
		return {
			x: stop.at[0] * halfWidth,
			y: stop.at[1] * HALF_HEIGHT,
			scale: Math.min(stop.size, stop.fit * 2 * halfWidth / forms[formIndexes[stop.form]].width)
		}
	}

	// the panel in the middle of the screen, next to the text that the shape passes after this stop
	// aside: 0 is at the width of the project, 1 is completely next to the text
	function getPassingPose(index, aside) {
		const media = elements[index === lastProject ? lastProject : firstProject].getBoundingClientRect()
		const ratio = media.height / media.width
		const freeLeft = Math.max(...passedTexts[index].map(text => text.getBoundingClientRect().right)) + GUTTER
		const space = (canvas.clientWidth - freeLeft - GUTTER) * (narrowScreen.matches ? PASSING_OVERFLOW : 1)
		const left = mix(media.left, freeLeft, aside)
		const width = mix(media.width, Math.min(space, innerHeight * PASSING_HEIGHT / ratio), aside)
		const height = width * ratio
		return toPose({ left, top: (innerHeight - height) / 2, width, height }, "panel")
	}

	// From one stop to the next one, along the free space next to the text in between
	function mixPassing(from, to, start, end, whole) {
		const { change, widthOut, topOut, aside, topIn, widthIn } = getStop(from, narrowScreen.matches).passing
		const amount = findPart(whole, change)
		const toFree = findPart(whole, widthOut)
		const toEnd = findPart(whole, widthIn)
		const free = getPassingPose(from, aside ? findPart(whole, aside) : 1)
		const { panelHeight } = free
		const heights = { sphere: 2, panel: panelHeight, wave: 0 }
		const getWidth = (pose, form) => pose.scale * forms[formIndexes[form]].width
		const getTop = (pose, form) => pose.y + pose.scale * heights[form] / 2
		const [fromForm, toForm] = [stops[from].form, stops[to].form]

		const width = mix(mix(getWidth(start, fromForm), getWidth(free, "panel"), toFree), getWidth(end, toForm), toEnd)
		const scale = width / mix(forms[formIndexes[fromForm]].width, forms[formIndexes[toForm]].width, amount)
		const height = scale * mix(heights[fromForm], heights[toForm], amount)
		// a line has no height, so it waits in the middle of the panel
		const freeTop = mix(free.y, getTop(free, "panel"), height / (getWidth(free, "panel") * panelHeight / panelWidth))
		// shift: how much higher or lower the page is, which moves the stops that follow an element
		const getShapeTop = shift => mix(
			mix(getTop(start, fromForm) + (stops[from].isTracked ? shift : 0), freeTop, findPart(whole, topOut)),
			getTop(end, toForm) + shift,
			findPart(whole, topIn)
		)
		const top = getShapeTop(0) + getRaise(from, to, height, getShapeTop)
		return { amount, x: mix(mix(start.x, free.x, toFree), end.x, toEnd), y: top - height / 2, scale, panelHeight }
	}

	// How far up the shape has to go to stay in view, because the next stop is still below the screen for a while.
	// Measured as if the page is where the progress is. While scrolling the page is further than that, and then the shape
	// would be pulled away from the image at the landing.
	function getRaise(from, to, height, getShapeTop) {
		const distance = centers[to] - centers[from]
		const restingMiddle = centers[from] + (progress - from) * distance
		const shift = (restingMiddle - scrollY - innerHeight / 2) / canvas.clientHeight * 2 * HALF_HEIGHT
		// no more in view than the next stop itself on arrival
		const box = elements[to].getBoundingClientRect()
		const arrival = (innerHeight / 2 + box.height / 2 - ARRIVAL * distance) / box.height
		// on a phone the canvas goes on behind the address bar, so its bottom can be lower than the one of the screen
		const bottom = (1 - innerHeight / canvas.clientHeight * 2) * HALF_HEIGHT
		return Math.max(0, bottom + height * Math.min(IN_VIEW, arrival) - getShapeTop(shift))
	}

	// From one stop straight to the next one
	function mixPoses(from, start, end, whole) {
		// amount: how far the form is. heightAmount: how far the shape is on its way up or down.
		const [heightAmount, amount] = stops[from].movesFirst ? splitMix(whole) : [whole, whole]
		// a stop without a panel takes the height of the other one, between two other forms it isn't used
		const startHeight = start.panelHeight ?? end.panelHeight ?? 0
		return {
			amount,
			x: mix(start.x, end.x, amount),
			y: mix(start.y, end.y, heightAmount),
			scale: mix(start.scale, end.scale, amount),
			panelHeight: mix(startHeight, end.panelHeight ?? startHeight, amount)
		}
	}

	function updateMotion(delta, isStill) {
		const oldX = mouse.smoothX
		if (!isStill) {
			// 2.5 times as fast while the cyberpunk look is on
			globe.longitude = turnGlobe(globe.longitude, delta, 1 + 1.5 * cyber.value)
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

	// The cyberpunk look is on while the mouse is inside the circle of the globe or the button is pressed, and only while
	// the form is still completely the sphere: from the intro up to the rest zone after About.
	function updateCyber(delta, isStill, state) {
		circle = state && progress <= 1 + REST ? toCircle({ x: state.offset[0], y: state.offset[1], scale: state.scale }) : null
		const isOn = circle && (cyber.isPressed || (pointer && isInsideCircle(pointer, circle)))
		const target = isOn ? 1 : 0
		// the glitch starts when the look starts, and never again while it stays on
		if (target > cyberTarget && !isStill) cyber.glitch = 1
		cyberTarget = target
		cyber.glitch = isStill ? 0 : Math.max(0, cyber.glitch - delta / GLITCH_SECONDS)
		const reach = delta / CYBER_SECONDS
		cyber.value = isStill ? target : cyber.value + clamp(target - cyber.value, -reach, reach)
	}

	function createState() {
		const { from, to, mix: whole } = findSegment(progress, stops.length)
		const start = getPose(from)
		const end = getPose(to)
		const { amount, x, y, scale, panelHeight } = stops[from].passing
			? mixPassing(from, to, start, end, whole)
			: mixPoses(from, start, end, whole)
		const theme = root.dataset.theme ?? (darkScheme.matches ? "dark" : "light")
		const look = mixStops(getStop(from, narrowScreen.matches), getStop(to, narrowScreen.matches), amount, theme)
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
			longitude: globe.longitude,
			bands,
			mouse: [(mouse.smoothX * halfWidth - x) / scale, (mouse.smoothY * HALF_HEIGHT - y) / scale],
			presence,
			wind,
			sweep: Math.sin(time * .35 + .6) * .9 + mouse.smoothX * .3,
			panelHeight,
			isDark: theme === "dark"
		}
	}

	function draw(now) {
		frame = 0
		const elapsed = now - lastFrame
		const delta = Math.min(elapsed / 1000, .05)
		lastFrame = now
		const isStill = reducedMotion.matches
		const scrolled = findProgress(scrollY + innerHeight / 2, centers)
		const target = isStill ? Math.round(scrolled) : scrolled
		progress = progress === null || isStill ? target : approach(progress, target, delta, 7)
		updateMotion(delta, isStill)
		const landed = isLanded(progress, firstProject, lastProject)
		const isResting = Math.abs(progress - target) < .004
		// when the page is landed the images are in charge and nothing is drawn
		const state = landed ? null : createState()
		updateCyber(delta, isStill, state)
		if (state) {
			// before the drawing: a new resolution clears the canvas
			if (followsDrawnFrame && elapsed <= LONGEST_FRAME) measure(elapsed)
			showPicture(progress < firstProject ? 0 : 1)
			renderer.draw({ ...state, cyber: cyber.value, glitch: cyber.glitch })
		}
		followsDrawnFrame = !landed && !isStill
		// after the drawing: the shape and the image of the page change places in the same frame
		root.dataset.work = landed ? "landed" : progress < firstProject ? "before" : "after"
		canvas.dataset.progress = progress
		canvas.dataset.longitude = globe.longitude
		canvas.dataset.cyber = cyber.value
		canvas.dataset.resting = isResting
		// landed and at rest there is nothing to do until the next scroll, but the look still has to fade out
		if (!isStill && !(landed && isResting && cyber.value === cyberTarget)) requestDraw()
	}

	// a slow screen gets fewer pixels
	function measure(elapsed) {
		frameTimes.push(elapsed)
		if (frameTimes.length < MEASURED_FRAMES) return
		const next = nextQuality(speed.state, frameTimes)
		frameTimes = []
		const hasChanged = next.quality !== speed.state.quality
		speed.state = next
		if (hasChanged) resize()
	}

	function toggleCyber() {
		cyber.isPressed = !cyber.isPressed
		myWorld.ariaPressed = cyber.isPressed
		requestDraw()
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
	// the first frame doesn't wait for the map
	let isStopped = false
	loadLand().then(map => {
		if (!map || isStopped) return
		renderer.setLand(map)
		requestDraw()
	})
	showShape(root, startPlace)
	measureStops()
	placeButton()
	myWorld.ariaPressed = cyber.isPressed
	myWorld.hidden = false
	addEventListener("resize", resize, { signal })
	addEventListener("scroll", requestDraw, { signal, passive: true })
	addEventListener("pointermove", event => {
		hasMouse = true
		mouse.x = event.clientX / canvas.clientWidth * 2 - 1
		mouse.y = 1 - event.clientY / canvas.clientHeight * 2
		pointer = event.pointerType === "mouse" ? { x: event.clientX, y: event.clientY } : null
		// with reduced motion nothing draws by itself
		requestDraw()
	}, { signal, passive: true })
	root.addEventListener("mouseleave", () => {
		pointer = null
		requestDraw()
	}, { signal })
	// the button, and a tap on the globe itself. A link or button over the globe does only its own job.
	myWorld.addEventListener("click", () => toggleCyber(), { signal })
	// the click itself may not say what was used (Safari), so it is the pointerdown before it
	let lastPointerType = ""
	document.addEventListener("pointerdown", event => lastPointerType = event.pointerType, { signal, capture: true })
	document.addEventListener("click", event => {
		if (lastPointerType === "mouse" || !(event.target instanceof Element) || event.target.closest("a, button")) return
		if (circle && isInsideCircle({ x: event.clientX, y: event.clientY }, circle)) toggleCyber()
	}, { signal })
	document.addEventListener("themechange", requestDraw, { signal })
	darkScheme.addEventListener("change", requestDraw, { signal })
	reducedMotion.addEventListener("change", requestDraw, { signal })
	bodySize.observe(document.body)

	function stop() {
		isStopped = true
		cancelAnimationFrame(frame)
		listeners.abort()
		bodySize.disconnect()
		renderer.destroy()
		canvas.hidden = true
		delete canvas.dataset.progress
		delete canvas.dataset.resting
		delete canvas.dataset.longitude
		delete canvas.dataset.cyber
		myWorld.hidden = true
		delete root.dataset.work
		return keepPlace(() => delete root.dataset.shape)
	}

	return { stop, getProgress: () => progress }
}

// the browser draws an image on whole pixels of the screen, so the shape has to do the same to fit exactly
function snapToPixels(box) {
	const [left, top, right, bottom] = [box.left, box.top, box.right, box.bottom]
		.map(value => Math.round(value * devicePixelRatio) / devicePixelRatio)
	return { left, top, width: right - left, height: bottom - top }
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
function showShape(root, place) {
	const target = isFirstStart && document.getElementById(location.hash.slice(1))
	// after a reload the browser goes back to where the visitor was, not to the target
	const isReload = performance.getEntriesByType("navigation")[0]?.type !== "navigate"
	const goesToTarget = target && !isReload && !hasLeft(target)
	isFirstStart = false
	keepPlace(() => root.dataset.shape = "running", place)
	if (goesToTarget) target.scrollIntoView({ behavior: "instant" })
}

// Did the visitor scroll away from the target of the url?
function hasLeft(target) {
	// at the top: some browsers only go to the target after this script
	if (scrollY === 0 && !document.querySelector(":target")) return false
	const end = document.documentElement.scrollHeight - innerHeight
	return Math.abs(scrollY - Math.min(scrollY + target.getBoundingClientRect().top, end)) >= 2
}

// Runs a change of the layout, while the text the visitor is looking at stays in its place.
// Returns where the page was before and after. Given back as `earlier` when the layout changes back: when the visitor
// hasn't scrolled in the meantime, the page goes back exactly to where it was, also at the top and at the bottom.
function keepPlace(change, earlier) {
	const isUnmoved = earlier && !hasScrolledSince(earlier)
	const before = scrollY
	const { text, top } = findPlace()
	change()
	if (isUnmoved) scrollTo({ top: earlier.before, behavior: "instant" })
	else if (text && before !== 0) scrollBy({ top: text.getBoundingClientRect().top - top, behavior: "instant" })
	return { before: isUnmoved ? earlier.before : before, after: scrollY }
}

// the page settles a pixel or so after a change of the layout, which is no scrolling by the visitor
function hasScrolledSince(place) {
	return Math.abs(scrollY - place.after) > 3
}

function findPlace() {
	const sections = [...document.querySelectorAll("section")]
	const section = sections.findLast(item => item.getBoundingClientRect().top <= innerHeight / 2)
	// the first text and not the section itself, which gets space above its text
	const text = section?.firstElementChild
	return { text, top: text?.getBoundingClientRect().top }
}
