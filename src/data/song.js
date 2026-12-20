// A 30 second preview from Apple, looked up at build time because Apple can change the preview url.
// The id is the ?i= in the url of the song on music.apple.com
const songId = 1441492959

export async function getSong(fetchJson = fetch) {
	try {
		const response = await fetchJson(`https://itunes.apple.com/lookup?id=${songId}&country=nl`)
		const [song] = (await response.json()).results

		return { previewUrl: song.previewUrl, appleMusicUrl: song.trackViewUrl }
	} catch {
		// no internet, Apple is down or the song is gone: the site just builds without the song
		return null
	}
}
