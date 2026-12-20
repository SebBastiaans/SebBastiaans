// The projects in the Work section while the shape runs: a button at every branch, and one project at a time that is
// shown in the place of the blob. Without the shape they are a plain list, without buttons.
// onChange runs after a project is opened or closed, not after reset(). The listeners stop with the signal, reset() brings back the list.
export function createProjects({ signal, onChange }) {
	const root = document.documentElement
	const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
	const projects = [...document.querySelectorAll(".project")].map(item => ({
		slug: item.dataset.slug,
		button: item.querySelector(".branch"),
		details: item.querySelector(".project-details"),
		title: item.querySelector("h3"),
		closeButton: item.querySelector(".project-close"),
		video: item.querySelector("video")
	}))
	// the index of the project that is shown, or null
	let open = null

	const hasFocus = ({ details }) => details.contains(document.activeElement)

	function toggleButtons(isShown) {
		for (const { button, closeButton } of projects) button.hidden = closeButton.hidden = !isShown
	}

	function playVideo() {
		const video = projects[open]?.video
		if (!video) return
		if (reducedMotion.matches) return video.pause()
		// play() fails when the browser blocks autoplay, then the image underneath just stays visible
		video.play().catch(() => {})
	}

	function show(index) {
		const { slug, button, title, video } = projects[index]
		open = index
		root.dataset.project = slug
		button.ariaExpanded = true
		title.focus({ preventScroll: true })
		if (video) video.currentTime = 0
		playVideo()
		onChange()
	}

	// movesFocus: back to the button of the project
	function hide(movesFocus) {
		const { button, video } = projects[open]
		open = null
		delete root.dataset.project
		button.ariaExpanded = false
		video?.pause()
		if (movesFocus) button.focus({ preventScroll: true })
	}

	// for the close button and Escape
	function closeAndReturn() {
		hide(true)
		onChange()
	}

	// for a visitor who goes on to another section: the focus only moves when it would be lost
	function close() {
		if (open === null) return
		hide(hasFocus(projects[open]))
		onChange()
	}

	// back to the page without the shape, which has to be there already: a title that is hidden can't take the focus
	function reset() {
		if (open !== null) hide(false)
		const focused = projects.find(({ button, closeButton }) => [button, closeButton].includes(document.activeElement))
		focused?.title.focus({ preventScroll: true })
		toggleButtons(false)
	}

	toggleButtons(true)
	// the details are hidden from now on, so the focus can't stay in them
	projects.find(hasFocus)?.button.focus({ preventScroll: true })
	projects.forEach(({ button, closeButton }, index) => {
		button.addEventListener("click", () => show(index), { signal })
		closeButton.addEventListener("click", closeAndReturn, { signal })
	})
	document.addEventListener("keydown", event => {
		if (event.key === "Escape" && open !== null) closeAndReturn()
	}, { signal })
	reducedMotion.addEventListener("change", playVideo, { signal })

	return { getOpen: () => open, close, reset }
}
