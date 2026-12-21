# Clothing and Cars

Music, Clothing and Cars are grouped under the heading "Other interests" (`id="interests"`). Music has [its own page](music.md). Each interest is a section with a title and a text; Clothing uses [`Interest.astro`](../src/components/Interest.astro) and Cars has [`Cars.astro`](../src/components/Cars.astro).

## Clothing: the cloth

The shape becomes cloth (form `cloth` in `stops.js`). On the way to Cars it stays in view, tucking into the corner while the text passes, and goes straight to the car as its cover. Test: `interests.spec.js`.

## Cars

- **The car**: the real car from Blender, in two small files: [`src/assets/car/car.bin`](../src/assets/car/car.bin) and `cover.bin`. [`scripts/make-car.mjs`](../scripts/make-car.mjs) makes them by hand from Blender files that are not in the repository; the format is described in [`src/shape/model.js`](../src/shape/model.js). The build doesn't run it.
- **The cover**: the cloth of Clothing falls over the car as a cover, with its color and weave (`covered` in `stops.js`). Cars and Contact are the cover over the real car.
- **Loading**: `loadCar` downloads the files after the page is drawn. Until they are there, or when it fails or the visitor saves data, the simple car of the formula stays.
- **Burnout**: between Cars and Contact the car spins its wheels, leaves tyre marks (`marks.js`, drawn in an SVG under the text) and smoke, and drives off. The numbers are in [`src/shape/burnout.js`](../src/shape/burnout.js): `amount` goes from 0 (car at its stop) to 1 (nothing left). Contact follows Cars directly.
- On a very low screen the car moves up so the smoke stays clear of the text.

Tests: `tests/unit/model.test.js`, `burnout.test.js`, `marks.test.js`; `tests/browser/car.spec.js`, `burnout.spec.js`.
