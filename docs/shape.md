# The living shape

One 3D shape, drawn on a fixed `<canvas class="shape">`, stays in view while you scroll. It is a sphere with a globe, a blob with branches, water, a wave, an equalizer, cloth, a car and a cover. The page text lies above it.

## Files

- [`src/shape/index.js`](../src/shape/index.js): `startShape` runs the frame loop: reads the scroll, mixes the stops, asks the renderer to draw.
- [`src/shape/stops.js`](../src/shape/stops.js): what the shape looks like at every stop: intro, about, work, stack, music, clothing, cars, contact. A stop has a form, a place (`at`), a size, a color per theme, a material and a floor. A *tracked* stop takes its place from an element in the page (the blob at Work, the line at Tech stack). Narrow screens (under 800px) and low screens override some numbers.
- [`src/shape/forms.js`](../src/shape/forms.js) and [`shaders/`](../src/shape/shaders): the forms as GLSL, drawn in one fragment shader. The car has its own program, and there are programs for the shadow and the smoke.
- [`src/shape/renderer.js`](../src/shape/renderer.js): WebGL2 setup, one draw per frame.
- [`src/shape/scroll.js`](../src/shape/scroll.js): the progress through the stops (0 = first, 1 = second, 1.5 = halfway to the third). The shape rests at a stop for a part of the way and moves in between.
- [`src/shape/path.js`](../src/shape/path.js): the poses (place and size) along the way, so the shape passes next to text and not over it, and `getClearPose` for Music.
- [`src/shape/place.js`](../src/shape/place.js): gives the sections room for the shape and keeps what you look at in place while that happens.
- [`src/shape/quality.js`](../src/shape/quality.js): lowers the pixel count (1, .75, .5) when frames are slow.
- [`src/shape/camera.js`](../src/shape/camera.js), `numbers.js`, `picture.js`: camera, math helpers, drawing on whole pixels.

## How it moves

The shape goes from stop to stop with the scroll. Between two stops `mixStops` mixes color, material, shadow, floor, turn and globe. `path.js` decides the place. Some transitions are special:

- *passing*: About to Work, the shape stays next to the text until it has gone by.
- *movesFirst*: Tech stack to Music, the shape first moves as a thin line and then changes form.
- *falling*: Work to Tech stack, the blob falls as water (see [Tech stack](tech-stack.md)).
- Clothing to Cars, the cloth goes to the car as its cover; between Cars and Contact the car leaves (see [Clothing and Cars](other-interests.md)).

## When it can't run

The page is complete without the shape.

| Situation | What happens |
| --- | --- |
| No JavaScript | The canvas stays `hidden`. Sections are plain text, projects a list. |
| No WebGL2, or a shader fails | `createRenderer` returns `null` or throws and `tryToCreateRenderer` logs it. The plain layout stays. |
| Reduced motion | The shape is drawn but doesn't animate by itself: it only follows the scroll. The wave stays still, and the scroll rests are zero. |
| Data saver, or no `DecompressionStream` | The real car isn't downloaded. The simple car of the formula stays. |
| Slow frames | `quality.js` steps the resolution down, and undoes it if that doesn't help. |

## Early layout (CLS 0)

While the shape runs the sections are higher and further apart. To keep the page from jumping when the script starts, an inline script in the `<head>` sets `data-shape-early` on `<html>` when `WebGL2RenderingContext` exists. The CSS then already uses the layout of the shape. When the shape starts it replaces the flag with `data-shape="running"`; when it can't start the flag is removed. After ten seconds without a shape the flag is removed anyway. `place.js` keeps the visitor's place during that change. Tests: `tests/browser/layout-shift.spec.js`.

## Tests

Unit tests per module in `tests/unit`. Browser tests: `shape.spec.js`, `page.spec.js`, `globe.spec.js`, `layout-shift.spec.js`.
