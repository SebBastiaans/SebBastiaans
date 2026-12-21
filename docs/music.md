# Music

The shape moves on the bass, mids and highs of the song that plays, one of three 30 second previews from Apple.

- [`src/data/song.js`](../src/data/song.js): `getSongs` looks up the preview url and the Apple Music link of the three songs at build time, because Apple can change them. The title and artist are kept in the file. A song Apple can't find is skipped; without internet the site builds without songs.
- [`src/components/Music.astro`](../src/components/Music.astro): the `<audio>`, the play button (hidden until JavaScript runs) and the list of songs under each other, each with its link in Apple Music: a thin arrow up to the right (an inline SVG, no words) with the name "Listen to <title> by <artist> on Apple Music" and a target of 2.75rem square. It has no line under it and turns accent on hover. Without JavaScript that is all there is; with it the songs are a radio group (the radios are hidden by `@media (scripting: none)`, so no room shifts when the script runs).
- [`src/shape/sound.js`](../src/shape/sound.js): `createSound` connects the audio to an analyser, the button and the song group: choosing a song sets the `src` of the same `<audio>` (and keeps playing if it played), and when a preview ends the next one starts; after the last it stops. `getBands` gives the loudness of the bass (40–140 Hz), mids (250–900 Hz) and highs (3000–8000 Hz) from 0 to 1, or `null` when nothing plays, and then the wave moves gently by itself.
- [`src/layouts/Page.astro`](../src/layouts/Page.astro): makes the sound before the shape, so the button also works when WebGL can't start.

A switch with Wave and Equalizer (radios named `music-view`) chooses the form: the wave, or the equalizer of [`src/shape/equalizer.js`](../src/shape/equalizer.js) with bars from bass on the left to highs on the right, each with a falling peak. The shape changes between them in .6 seconds. Without a song the bars stand still.

The song pauses when the Music section leaves the screen. With reduced motion it plays, but the wave stays still.

The bands are tuned for this song, which is mastered much louder than the test beat of the prototype. The bass is raised to the power 6, the mids are times .4 and the highs times .15 (see `getBands`). With another song, measure the bands again and adjust those numbers.

At rest the shape of Music (the wave and the equalizer) stays whole in view and clear of the heading "Other interests": `getClearPose` in [`src/shape/path.js`](../src/shape/path.js) puts it in the middle of the screen, higher when the text is in the way, and smaller when it doesn't fit between 16px from the top and 24px above the heading (never below a quarter of its size). On a low window it gets small, but it is never cut off or over text.
