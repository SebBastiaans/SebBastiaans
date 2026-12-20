// the stops of the shape, in the order of the page
export const names = ["intro", "about", "work-first", "work-last", "stack", "music", "clothing", "cars", "contact"]

const waitForProgress = (page, progress) => page.waitForFunction(progress => {
	const { resting, progress: current } = document.querySelector(".shape").dataset
	return resting === "true" && Math.abs(current - progress) < .006
}, progress)

// the font and the lazy photo of About move the text when they load, after the place to scroll to is chosen
const waitForLayout = page => page.evaluate(async () => {
	const photo = document.querySelector(".profile-photo")
	photo.loading = "eager"
	await Promise.all([document.fonts.ready, photo.decode()])
})

export const goTo = async (page, name) => {
	await waitForLayout(page)
	await page.locator(`[data-stop="${name}"]`).evaluate(item => {
		const box = item.getBoundingClientRect()
		scrollTo({ top: scrollY + box.top + box.height / 2 - innerHeight / 2, behavior: "instant" })
	})
	await waitForProgress(page, names.indexOf(name))
}

// also between two stops, for example 1.5
export const goToProgress = async (page, progress) => {
	await waitForLayout(page)
	await page.locator("[data-stop]").evaluateAll((items, progress) => {
		const centers = items.map(item => {
			const box = item.getBoundingClientRect()
			return scrollY + box.top + box.height / 2
		})
		const from = Math.floor(progress)
		const middle = centers[from] + (centers[from + 1] - centers[from]) * (progress - from)
		scrollTo({ top: middle - innerHeight / 2, behavior: "instant" })
	}, progress)
	await waitForProgress(page, progress)
}

export const collectErrors = page => {
	const errors = []
	page.on("pageerror", error => errors.push(error.message))
	page.on("console", message => message.type() === "error" && errors.push(message.text()))
	return errors
}
