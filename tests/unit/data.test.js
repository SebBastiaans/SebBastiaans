import { test } from "node:test"
import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { projects } from "../../src/data/projects.js"
import { techniques, levelLabels } from "../../src/data/techniques.js"
import { getSong } from "../../src/data/song.js"
import { principles } from "../../src/data/principles.js"

test("the four projects are complete and in order", () => {
	assert.deepEqual(projects.map(({ title }) => title),
		["Q42 and Teylers Museum", "Squad page", "For the plot", "Automated AI trade tool"])
	assert.deepEqual(projects.map(({ slug }) => slug),
		["q42-and-teylers-museum", "squad-page", "for-the-plot", "automated-ai-trade-tool"])
	for (const project of projects) {
		assert.ok(project.title && project.shortTitle && project.description)
		assert.match(project.github, /^https:\/\/github\.com\//)
		assert.ok(["school", "personal"].includes(project.category))
		assert.ok(existsSync(`src/assets/pics/${project.image}`))
		if (project.video) assert.ok(existsSync(`src/assets/videos/${project.video}`))
	}
})

test("the squad page is the first one, in NodeJS", () => {
	assert.equal(projects[1].image, "team-squad-page.png")
})

test("every technique has a level", () => {
	assert.equal(techniques.length, 25)
	assert.ok(techniques.every(({ level }) => levelLabels[level]))
})

test("the four principles of RAPPE are in order and have a text", () => {
	assert.deepEqual(principles.map(({ letters }) => letters), ["R", "A", "P", "PE"])
	assert.deepEqual(principles.map(({ name }) => name), ["Responsive", "Accessible", "Performant", "Progressively enhanced"])
	for (const { letters, name, text } of principles) assert.ok(letters && name && text, name)
})

test("the song is null when Apple can't be reached", async () => {
	assert.equal(await getSong(async () => { throw new Error("offline") }), null)
})

test("the song is null when Apple finds nothing", async () => {
	assert.equal(await getSong(async () => ({ ok: true, json: async () => ({ results: [] }) })), null)
})

test("the song has a preview and an Apple Music link", async () => {
	const song = await getSong(async () => ({
		ok: true,
		json: async () => ({ results: [{ previewUrl: "https://example.com/preview.m4a", trackViewUrl: "https://music.apple.com/song" }] }),
	}))
	assert.deepEqual(song, { previewUrl: "https://example.com/preview.m4a", appleMusicUrl: "https://music.apple.com/song" })
})
