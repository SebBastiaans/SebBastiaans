# Music

The shape moves on the bass, mids and highs of my favorite song, a 30 second preview from Apple.

- [`src/data/song.js`](../src/data/song.js): looks up the preview url at build time, because Apple can change it. Without internet the site builds without the song.
- [`src/components/Music.astro`](../src/components/Music.astro): the `<audio>`, the play button (hidden until JavaScript runs) and the link to the song in Apple Music.
- [`src/shape/sound.js`](../src/shape/sound.js): `createSound` connects the audio to an analyser and the button. `getBands` gives the loudness of the bass (40–140 Hz), mids (250–900 Hz) and highs (3000–8000 Hz) from 0 to 1, or `null` when nothing plays, and then the wave moves gently by itself.
- [`src/layouts/Page.astro`](../src/layouts/Page.astro): makes the sound before the shape, so the button also works when WebGL can't start.

The song pauses when the Music section leaves the screen. With reduced motion it plays, but the wave stays still.

The bands are tuned for this song, which is mastered much louder than the test beat of the prototype. The bass is raised to the power 6, the mids are times .4 and the highs times .15 (see `getBands`). With another song, measure the bands again and adjust those numbers.
