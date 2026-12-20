import { defineConfig, devices } from "@playwright/test"

// PORT lets a second run go next to a preview server that is already running
const port = process.env.PORT ?? 4321

export default defineConfig({
	testDir: "tests/browser",
	fullyParallel: true,
	use: { baseURL: `http://localhost:${port}` },
	webServer: {
		command: `npm run preview -- --port ${port} --ignore-lock`,
		url: `http://localhost:${port}`,
		reuseExistingServer: false,
	},
	projects: [
		{ name: "wide", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
		{ name: "narrow", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, hasTouch: true } },
	],
})
