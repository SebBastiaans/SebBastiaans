// The songs of Music, in this order. Each is a 30 second preview from Apple, looked up at build time because Apple can
// change the preview url. The id is the ?i= in the url of the song on music.apple.com. The title and the artist are
// the ones the page shows: Apple's own can be longer, for example with "(Radio Edit)".
const songs = [
	{ id: 1441492959, title: "What Goes Around...Comes Around", artist: "Justin Timberlake" },
	{ id: 1690685353, title: "Am I Dreaming", artist: "Metro Boomin, A$AP Rocky & Roisee" },
	{ id: 1752786201, title: "Sal Rosa", artist: "Latin Mafia" },
]

async function getSong({ id, title, artist }, fetchJson) {
	try {
		const response = await fetchJson(`https://itunes.apple.com/lookup?id=${id}&country=nl`)
		const [found] = (await response.json()).results

		return { id, title, artist, previewUrl: found.previewUrl, appleMusicUrl: found.trackViewUrl }
	} catch {
		// no internet, Apple is down or the song is gone: the site just builds without it
		return null
	}
}

export async function getSongs(fetchJson = fetch) {
	return (await Promise.all(songs.map(song => getSong(song, fetchJson)))).filter(Boolean)
}
