import { test } from "node:test"
import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { projects } from "../../src/data/projects.js"
import { techniques, levelLabels } from "../../src/data/techniques.js"
import { getSong } from "../../src/data/song.js"

test("every project is complete", () => {
	assert.equal(projects.length, 8)
	for (const project of projects) {
		assert.ok(project.title && project.description)
		assert.match(project.github, /^https:\/\/github\.com\//)
		assert.ok(["school", "personal"].includes(project.category))
		assert.ok(existsSync(`src/assets/pics/${project.image}`))
		if (project.video) assert.ok(existsSync(`src/assets/videos/${project.video}`))
	}
})

test("every technique has a level", () => {
	assert.equal(techniques.length, 25)
	assert.ok(techniques.every(({ level }) => levelLabels[level]))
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
