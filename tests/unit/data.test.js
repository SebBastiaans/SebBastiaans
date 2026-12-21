import { test } from "node:test"
import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { projects } from "../../src/data/projects.js"
import { techniques, levelLabels } from "../../src/data/techniques.js"
import { getSongs } from "../../src/data/song.js"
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
	assert.equal(techniques.length, 27)
	assert.ok(techniques.every(({ level }) => levelLabels[level]))
})

test("the four principles of RAPPE are in order and have a text", () => {
	assert.deepEqual(principles.map(({ name }) => name), ["Responsive", "Accessible", "Performant", "Progressively enhanced"])
	for (const principle of principles) assert.deepEqual(Object.keys(principle), ["name", "text"])
	for (const { name, text } of principles) assert.ok(name && text, name)
})

// Apple answers per id, with the preview and the link of that song
const fakeApple = (missing = []) => async url => {
	const id = Number(new URL(url).searchParams.get("id"))
	if (missing.includes(id)) return { ok: true, json: async () => ({ results: [] }) }
	return { ok: true, json: async () => ({ results: [{ previewUrl: `https://example.com/${id}.m4a`, trackViewUrl: `https://music.apple.com/song/${id}` }] }) }
}

test("the songs are in order, with a title, an artist, a preview and an Apple Music link", async () => {
	const songs = await getSongs(fakeApple())
	assert.deepEqual(songs.map(({ id }) => id), [1441492959, 1690685353, 1752786201])
	assert.deepEqual(songs.map(({ title }) => title), ["What Goes Around...Comes Around", "Am I Dreaming", "Sal Rosa"])
	assert.deepEqual(songs.map(({ artist }) => artist), ["Justin Timberlake", "Metro Boomin, A$AP Rocky & Roisee", "Latin Mafia"])
	assert.equal(songs[1].previewUrl, "https://example.com/1690685353.m4a")
	assert.equal(songs[1].appleMusicUrl, "https://music.apple.com/song/1690685353")
})

test("a song Apple can't find is skipped", async () => {
	const songs = await getSongs(fakeApple([1690685353]))
	assert.deepEqual(songs.map(({ id }) => id), [1441492959, 1752786201])
})

test("there are no songs when Apple can't be reached", async () => {
	assert.deepEqual(await getSongs(async () => { throw new Error("offline") }), [])
})
