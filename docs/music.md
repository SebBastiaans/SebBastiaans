# Music

The shape moves on the bass, mids and highs of the song that plays, one of three 30 second previews from Apple.

- [`src/data/song.js`](../src/data/song.js): `getSongs` looks up the preview url and the Apple Music link of the three songs at build time, because Apple can change them. The title and artist are kept in the file. A song Apple can't find is skipped; without internet the site builds without songs.
- [`src/components/Music.astro`](../src/components/Music.astro): the `<audio>`, the play button (hidden until JavaScript runs) and the list of songs under each other, each with its link in Apple Music. Without JavaScript that is all there is; with it the songs are a radio group (the radios are hidden by `@media (scripting: none)`, so no room shifts when the script runs).
- [`src/shape/sound.js`](../src/shape/sound.js): `createSound` connects the audio to an analyser, the button and the song group: choosing a song sets the `src` of the same `<audio>` (and keeps playing if it played), and when a preview ends the next one starts; after the last it stops. `getBands` gives the loudness of the bass (40–140 Hz), mids (250–900 Hz) and highs (3000–8000 Hz) from 0 to 1, or `null` when nothing plays, and then the wave moves gently by itself.
- [`src/layouts/Page.astro`](../src/layouts/Page.astro): makes the sound before the shape, so the button also works when WebGL can't start.

The song pauses when the Music section leaves the screen. With reduced motion it plays, but the wave stays still.

The bands are tuned for this song, which is mastered much louder than the test beat of the prototype. The bass is raised to the power 6, the mids are times .4 and the highs times .15 (see `getBands`). With another song, measure the bands again and adjust those numbers.
