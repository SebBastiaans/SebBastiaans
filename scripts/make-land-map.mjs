// Makes src/assets/land.png, the map of the globe: white is land, black is sea, 720 x 360 pixels, equirectangular.
// The land comes from Natural Earth (public domain), the file ne_110m_land.geojson of nvkelso/natural-earth-vector.
// Run it by hand when the map has to change: node scripts/make-land-map.mjs
// The site build doesn't run it. The PNG is in the repository.
import { writeFile } from "node:fs/promises"
import sharp from "sharp"

const SOURCE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson"
const WIDTH = 720
const HEIGHT = 360
const OUTPUT = new URL("../src/assets/land.png", import.meta.url)

const response = await fetch(SOURCE)
if (!response.ok) throw new Error(`${SOURCE}: ${response.status}`)
// downloaded data: read as data only
const { features } = JSON.parse(await response.text())

// longitude -180 to 180 and latitude 90 to -90 become the pixels of the map, the first row is the north
const toPoint = ([longitude, latitude]) => {
	if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) throw new Error("not a coordinate")
	return `${((longitude + 180) / 360 * WIDTH).toFixed(2)},${((90 - latitude) / 180 * HEIGHT).toFixed(2)}`
}
const polygons = features.flatMap(({ geometry }) => geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates)
const path = polygons.map(rings => rings.map(ring => `M${ring.map(toPoint).join("L")}Z`).join("")).join("")

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">
	<rect width="${WIDTH}" height="${HEIGHT}" fill="#000"/>
	<path d="${path}" fill="#fff" fill-rule="evenodd"/>
</svg>`

// two colors: the shader reads a dot as land or sea, so the edges need no grays
const png = await sharp(Buffer.from(svg)).greyscale().threshold(128).png({ palette: true, colours: 2, compressionLevel: 9 }).toBuffer()
await writeFile(OUTPUT, png)
console.log(`${OUTPUT.pathname}: ${png.length} bytes`)
