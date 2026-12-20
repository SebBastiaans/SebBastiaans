import { defineConfig, devices } from "@playwright/test"

export default defineConfig({
	testDir: "tests/browser",
	fullyParallel: true,
	use: { baseURL: "http://localhost:4321" },
	webServer: {
		command: "npm run preview",
		url: "http://localhost:4321",
		reuseExistingServer: true,
	},
	projects: [
		{ name: "wide", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
		{ name: "narrow", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, hasTouch: true } },
	],
})
