# Tech stack

The section ([`TechStack.astro`](../src/components/TechStack.astro)) lists the techniques in three groups by how well I master them, under a thin line. The shape arrives at that line as water.

## Adding a technique

Everything is in [`src/data/techniques.js`](../src/data/techniques.js). One line per technique:

```js
{ name: "Figma", level: 3 },
```

`level` is 3 (masters it well), 2 (reasonably) or 1 (basics). The component groups them in that order, in the order of the list. `tests/unit/data.test.js` checks the data.

## The water

`<hr data-stop="stack">` is the tracked stop of Tech stack. Between Work and Tech stack ([`src/shape/fall.js`](../src/shape/fall.js), `getFall`) the blob:

1. goes in a little and becomes water (0 to .3 of the way),
2. falls, faster and faster (.3 to .5),
3. hits the line and spreads, with a rim and rings (.5 to .75),
4. the rings die out and it gets wider and thinner until it is the line (.75 to 1).

The water and the Tech stack line stay white. At Work the shape first goes aside from the text (`falling.aside` in `stops.js`). On narrow screens the project names are below the blob, so it goes aside sooner. Without the shape the line is a plain `<hr>`. With reduced motion the shape doesn't animate on its own.

Tests: `tests/unit/fall.test.js`, `tests/browser/water.spec.js`. Principles (`Principles.astro`, `src/data/principles.js`) follow in the same section; test: `principles.spec.js`.
