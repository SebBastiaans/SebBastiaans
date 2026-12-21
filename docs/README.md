# How my portfolio works

My personal portfolio, live at [sebbastiaans.com](https://sebbastiaans.com). A static [Astro](https://astro.build) site with plain CSS and JavaScript, no framework on the page. One shape drawn with WebGL2 travels through the whole page, and the page is complete without it.

## Getting started

```bash
npm install
npm run dev           # development server
npm run build         # static site in /dist
npm run preview       # preview the build
npm test              # unit tests (node --test, tests/unit)
npm run test:browser  # builds, then runs the Playwright tests in tests/browser
```

The browser tests run in two Playwright projects: `wide` (1440x900) and `narrow` (390x844, touch). They start `npm run preview` themselves on port 4321. Set `PORT` to use another port, for example `PORT=4399 npm run test:browser`, so a run can go next to a preview that is already running.

## Structure

```
src/
├── pages/index.astro     the one page: puts the sections together inside <main>
├── layouts/Page.astro    <head>, theme and early-layout scripts, the canvas, starts the sound and the shape
├── components/           one file per section (Intro, About, Work, TechStack, Music, Cars, Contact, ...)
├── data/                 projects, techniques, principles, songs
├── shape/                the living shape: stops, path, renderer, shaders, sound, car (see shape.md)
├── styles/global.css     colors, type, links, focus ring, the layout while the shape runs
└── assets/               fonts, project pictures and videos, the map of the globe, the car files
scripts/                  make-car.mjs and make-land-map.mjs: make the binary assets by hand
tests/unit/               tests of the plain-number modules in src/shape and src/data
tests/browser/            Playwright tests per feature
```

## Features

- [The living shape](shape.md): the WebGL shape, its stops, the path between them and what happens when it can't run
- [Work](work.md): the blob with a branch for every project, and the project previews
- [Tech stack](tech-stack.md): the techniques by level, and the water that falls into their line
- [Music](music.md): three songs, the wave and the equalizer, the audio
- [Clothing and Cars](other-interests.md): the cloth, the car, its cover and the burnout
- [Header and links](header-and-links.md): the header with a container query, the hover line and the focus ring
- [Contact](contact.md): the links, the email address and the theme toggle

Specs and plans of earlier work are in [`superpowers/`](superpowers/).

## Rules of the codebase

- Plain CSS with custom properties in `:root` of `global.css` (colors, page padding). Component styles live in the `.astro` file.
- Without JavaScript or WebGL2 the page is a normal document with all content. Everything extra is added on top.
- The text above the numbers in `src/shape` is written as comments: most modules are plain numbers and have unit tests.
