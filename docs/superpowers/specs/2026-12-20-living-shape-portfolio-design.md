# Design: portfolio V2, the living shape

Status: approved by Seb on 2026-12-20. Prototype: [`prototypes/living-shape/index.html`](../../../prototypes/living-shape/index.html).

## Intent

A portfolio that is an experience and also a clear overview of Seb's work and interests (music, clothing and cars), in a minimalist Scandinavian style.

One shape travels along through the whole page and changes form and material in every section. Because it is the only thing that moves noticeably, the rest can stay calm.

## Goals

- A visitor remembers the shape, and can name what Seb makes and what he likes.
- Every project can be found, read and opened without waiting for an animation.
- The content of the current site stays roughly the same. Interests are new.
- Seb can add a shape or a project without touching the rest.

**Not in this version:** separate project pages, a CMS, more languages, a blog, models from Blender (prepared for, see [Blender](#blender-later)).

**It has failed when:** the page stutters on a phone, the text can't be read without JavaScript, or the effects draw more attention than the work.

## Approaches

| Choice | Options | Chosen |
| --- | --- | --- |
| Framework | Astro / no framework / keep SvelteKit | **Astro**, by Seb. Components, images and build-time data without a framework in the browser |
| Concept | One living shape / gallery of small artworks / Nordic landscape | **Living shape**, by Seb. Work and interests become one story |
| Rendering | Own WebGL2 / Three.js | **Own WebGL2** (proposal). The prototype already works this way without dependencies. Three.js only becomes useful with imported models |
| Scroll animation | One own loop / GSAP | **Own loop** (proposal). GSAP was in the first idea, but the prototype showed that one scroll value is enough. Add it only when an animation really needs a timeline |

## The page

One page, in English. The stops of the shape, from top to bottom:

| Section | Content | Shape |
| --- | --- | --- |
| Intro | Name, "Front-end development & design", Utrecht | Matte sphere, breathes, bulges towards the mouse |
| About | Profile photo, short list from the current hero and biography (the duplicate lines merged, "accesible" corrected) | The same sphere, smaller, next to the text |
| Work | The 8 projects that are visible now, in the current order | Unfolds into the frame of the first project |
| Tech stack | All techniques as plain text in three groups: masters it well, reasonably, basics | Pulled flat into a thin line above the list |
| Music | One sentence, the favorite song with a play button and a link to Apple Music | The line becomes a liquid wave that moves on the bass, mids and highs |
| Clothing | One sentence | Fabric that folds, and sways when the mouse passes |
| Cars | One sentence | Lacquered car body with strips of light sliding over it |
| Contact | Instagram, GitHub, LinkedIn, WhatsApp, theme toggle | Comes to rest as a small sphere |

### Navigation

The name and the links Work, Interests and Contact are at the top of the page. They scroll away with it, so text never slides underneath. Links are normal anchors (`#work`, `#music`, `#contact`).

### Work

Projects are normal HTML: a large image, title, description, the label "school" or "personal", a link to the live site and a link to GitHub.

1. The shape lands exactly on the image of the first project and shows that image.
2. Once it has landed, the canvas hides and the real `<img>` is visible. The visitor scrolls through the projects as a normal page.
3. At the last project the shape takes over the image in the same way and leaves for the tech stack.

So images stay sharp, videos keep working and every project is a normal link. Videos play muted, only on screen, with a pause button, as they do now.

The filter disappears: with 8 projects the label is enough. The carousel, the bento grid and the bouncing text are replaced by the shape.

### Style

- **Color:** the palette of the prototype. Page `#f0f0ec` / `#151716`, text `#262a29` / `#e9e9e3`, secondary text `#5d6461` / `#a2a8a4`, one green accent `#3a645c` / `#4f8278`. Text has a contrast of at least 4.5:1.
- **Type:** only Roboto Flex. Three sizes: name, section title and body text.
- **Layout:** lots of empty space, no cards, borders only on buttons. On wide screens the text is next to or under the shape. Under 800px the shape is at the top and the text at the bottom.
- **Dark mode:** follows the device. The toggle overrides it and is remembered, as on the current site.

## How it is built

Astro 7, static output, plain CSS and JavaScript, no UI framework. The conventions in [`fdnd-code-conventies.md`](../../../fdnd-code-conventies.md) apply.

```
src/
├── pages/index.astro         puts the sections in order
├── layouts/Page.astro        head, theme script, canvas
├── components/               one .astro file per section, Project.astro, ThemeToggle.astro
├── data/
│   ├── projects.js           text, links, image and video per project
│   ├── techniques.js         from the current tech-stack.js, without the tile shapes
│   └── song.js               looks up the Apple preview at build time, null when that fails
├── shape/
│   ├── index.js              starts and stops everything
│   ├── stops.js              per section: form, place, size, rotation, color and material
│   ├── scroll.js             scroll position → from which stop to which, and how far
│   ├── renderer.js           WebGL: grid, programs, shadow, draw
│   ├── sound.js              loudness of bass, mids and highs
│   └── shaders/              one file per form, plus light and material
├── styles/global.css
└── assets/                   images, videos, icons, font
```

### The engine

- The shape is one grid of points. Every form is a function from a place on the grid to a place in space, so every form can flow into every other one.
- An element with `data-stop="name"` in the HTML marks a stop. `scroll.js` uses the middles of those elements. Around a stop the shape rests for 20% of the distance on both sides and changes in between, like the prototype.
- `scroll.js` has no DOM or WebGL in it: numbers in, numbers out. That makes it testable.
- `renderer.js` gets one object with the current state, and doesn't know about sections.
- For Work the place and size come from the measured position of the image, with no rotation, so both fit exactly.
- The line for the tech stack is the wave with almost no depth or movement, so it is not a separate form.
- `index.js` returns a function that removes all listeners, sound and WebGL resources.

### Adding a form

Add a shader file, a stop in `stops.js` and `data-stop` on the section. The documentation describes these three steps.

## For everyone

| Situation | What the visitor gets |
| --- | --- |
| No JavaScript or no WebGL2 | The complete page with text, images and links. No empty space where the shape would be, and no play button |
| WebGL context is lost | The canvas hides, the page stays as it is. The shape returns when the context does |
| Reduced motion | One still shape per section, no in-between forms. Music plays, but the wave doesn't move. Videos don't start by themselves |
| Song could not be found | Music without the play button, with a wave that moves gently |
| Keyboard and screen reader | Everything reachable in reading order with visible focus. The canvas is `aria-hidden` |

Sound only starts after a click, and stops when the visitor leaves the Music section.

## Speed

- 60 fps on a recent laptop. On a real mid-range phone at least 50 fps on average while scrolling.
- Phones get a smaller grid. When frames stay too slow, the resolution of the canvas is lowered in steps.
- Nothing is drawn while the canvas is hidden or the tab is in the background.
- JavaScript at most 20 KB compressed. Text and layout never wait for the shape.
- Roboto Flex goes from 747 KB to at most 150 KB, by only keeping the axes and characters that are used.
- Images go through `astro:assets` as AVIF and WebP in several widths.

## Testing

- **Automatic (`node --test`):** scroll position to stops (before the first, on, between and after the last), project data (required fields, valid category), and the song lookup when Apple fails.
- **In the browser:** every stop and every transition on 1440×900 and 390×844, light and dark, reduced motion, without JavaScript, and without WebGL.
- **By hand:** a real iPhone and, when available, an Android phone. Safari, Firefox and Chrome. The prototype has only been checked in a desktop browser.

## Moving over

1. Build on the branch `V2`. The live site only deploys from `main`, so it stays online unchanged.
2. Replace SvelteKit in the root of the project. The old version stays available in git history and on `main`.
3. Change the upload path in `.github/workflows/deploy.yml` from `./build` to `./dist`. Astro 7.5 needs Node 22.23.4 or newer.
4. Update `docs/README.md` and add `docs/living-shape.md`. Remove the documents of features that disappear.
5. Remove the prototype when the real version contains everything from it.

Merging into `main` publishes the site, so that only happens after Seb gives the go-ahead.

## Blender, later

Not needed for this version: sphere, wave and fabric are formulas, because they have to react live.

Blender is useful for forms that are hard to write as a formula. The car is the first candidate.

- A normal model has its own points, so it can't flow into the other forms. In Blender a grid with the same number of points as ours has to be wrapped around the model (Shrinkwrap).
- The positions are exported to a small file that the shader reads instead of the formula. The other forms, the scrolling and the materials stay the same.
- Loose parts, such as wheels, can't be part of the one shape. They would be a separate model, and that is when Three.js becomes worth considering.

Before building this, first a small test: one car, at most 300 KB, next to the current formula on a phone.

## Text for the interests

Written from Seb's own keywords, he can still change the wording:

- **Music:** "Melodies, bass and nostalgia."
- **Clothing:** "I express myself in what I wear. My outfit tells you my mood."
- **Cars:** "The first word I could say as a kid was “auto”, Dutch for car. It's the looks, the sound and the feeling."

## Proposals, approved with this design

The order of the sections, no project filter, tech stack as text instead of the bento grid, own WebGL instead of Three.js, no GSAP for now, and the car, the colors and the pace staying as they are in the prototype.
