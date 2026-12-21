// Keeps what the visitor is looking at in its place while the layout changes: the shape needs room between the sections.

// only the first start may go to the target of the url, a restart never moves the page
let isFirstStart = true

// Makes room for the shape between the sections.
// onShow: the rest of the change of the layout, before the page is put back in its place
export function showShape(root, place, onShow) {
	const target = isFirstStart && document.getElementById(location.hash.slice(1))
	// after a reload the browser goes back to where the visitor was, not to the target
	const isReload = performance.getEntriesByType("navigation")[0]?.type !== "navigate"
	const goesToTarget = target && !isReload && !hasLeft(target)
	isFirstStart = false
	keepPlace(() => {
		root.dataset.shape = "running"
		delete root.dataset.shapeEarly
		onShow()
	}, place)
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
export function keepPlace(change, earlier) {
	const isUnmoved = earlier && !hasScrolledSince(earlier)
	const before = scrollY
	const { section, text, top } = findPlace()
	change()
	if (isUnmoved) scrollTo({ top: earlier.before, behavior: "instant" })
	else if (text && before !== 0) scrollBy({ top: getDistance(section, text, top), behavior: "instant" })
	return { before: isUnmoved ? earlier.before : before, after: scrollY }
}

// How far to scroll until this text of a section is at `top` on the screen. A part that stays in its place during the
// scrolling doesn't tell that itself, its section does.
function getDistance(section, text, top) {
	const held = section.querySelector(".pinned") ?? section
	const box = section.getBoundingClientRect()
	const heldBox = held.getBoundingClientRect()
	const heldTop = top - (text.getBoundingClientRect().top - heldBox.top)
	// above the screen it is past its hold
	return box.top - heldTop + (heldTop < 0 ? box.height - heldBox.height : 0)
}

// the page settles a pixel or so after a change of the layout, which is no scrolling by the visitor
export function hasScrolledSince(place) {
	return Math.abs(scrollY - place.after) > 3
}

function findPlace() {
	const sections = [...document.querySelectorAll("section")]
	const section = sections.findLast(item => item.getBoundingClientRect().top <= innerHeight / 2)
	// the first text and not the section itself, which gets space above its text
	const text = (section?.querySelector(".pinned") ?? section)?.firstElementChild
	return { section, text, top: text?.getBoundingClientRect().top }
}
