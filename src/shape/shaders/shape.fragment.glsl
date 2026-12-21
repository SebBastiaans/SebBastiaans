#version 300 es
precision highp float;
// the same as in the vertex shader, which shares uBarCount
precision highp int;
in vec3 vPosition;
in vec3 vNormal;
in vec2 vUv;
in float vPointed;
in float vArrived;
in float vShift;
in float vEqualizer;
uniform vec3 uColor;
uniform vec4 uMaterial; // gloss, weave, picture, sheen
uniform float uSweep;
uniform bool uHasPicture; // without a picture the form keeps its own color
uniform sampler2D uPicture;
uniform float uGlobe; // how much of the globe is drawn, from 0 to 1
uniform float uLongitude; // the longitude in front, in degrees
uniform sampler2D uLand; // the map: white is land, the first row is the north
uniform bool uHasLand; // without the map it is a plain sphere
uniform vec3 uAccent;
uniform float uCyber; // from 0 to 1, how far the cyberpunk look is
uniform float uTime;
uniform vec3 uOffset;
uniform float uScale;
uniform float uBars[16]; // the level of every bar of the equalizer, from 0 to 1
uniform float uPeaks[16]; // the block that stays up above every bar, from 0 to 1
uniform int uBarCount;
out vec4 color;

// degrees between the rows of dots
const float STEP = 1.8;
// radius of a dot, in degrees
const float DOT = .54;
// longitude and latitude of Utrecht, the same place as UTRECHT in globe.js
const vec2 UTRECHT = vec2(5.12, 52.09);
const vec3 CYAN = vec3(.098, .941, 1.);
const vec3 MAGENTA = vec3(1., .169, .839);
// the equalizer: blocks per bar, of which the lower 7 are in the color of the shape, the next 3 amber and the top 2 red
const float BLOCKS = 12.;
const vec3 AMBER = vec3(.851, .643, .255);
const vec3 RED = vec3(.784, .314, .235);
// how much of an unlit block is still visible
const float UNLIT = .16;

// a photo studio: soft light from above, and strips of light that slide along
vec3 studio(vec3 r) {
	float sky = smoothstep(-.35, .9, r.y);
	float top = smoothstep(.5, .62, r.y) * smoothstep(.98, .84, r.y);
	float d = r.x + r.y * .35 - uSweep;
	float strip = smoothstep(.16, .06, abs(d)) + .5 * smoothstep(.07, .03, abs(d + .38));
	return vec3(.04 + .26 * sky) + vec3(.4) * top + vec3(.9) * strip * smoothstep(-.1, .3, r.y);
}

// The land as fine dots: rows of equal latitude, with fewer dots per row towards the poles, so they are spread evenly.
// A dot is on or off by the map at its middle. The map moves, not the sphere: its longitude is the one of the grid plus
// the turn. Returns x: the land. y: Utrecht. z: the land dots that are a city light. w: a soft glow around the land dots.
vec4 globeDots() {
	if (uGlobe == 0. || !uHasLand) return vec4(0.);
	float lat = (.5 - vUv.y) * 180.;
	// 0 to 360 degrees along the map, from the date line
	float x = vUv.x * 360. + uLongitude;
	float wrapped = mod(x, 360.);
	float row = floor((lat + 90.) / STEP);
	float rowLat = (row + .5) * STEP - 90.;
	float cosLat = cos(radians(rowLat));
	float cell = 360. / max(1., floor(360. * cosLat / STEP + .5));
	// every other row sits half a cell aside
	float shift = mod(row, 2.) * .5;
	float column = floor(wrapped / cell - shift);
	float middle = (column + .5 + shift) * cell;

	// a degree on the screen is a pixel wide: the dots fade into an even tone where they get too small
	vec2 pixel = fwidth(vec2(x, lat));
	float size = max(pixel.x * cosLat, pixel.y);
	float fade = smoothstep(.5, 1.2, size / DOT);
	float spread = 3.14159 * DOT * DOT / (STEP * STEP);

	// the land dots that touch Utrecht are left out, so its dot is one clean round dot
	float cosCity = cos(radians(UTRECHT.y));
	vec2 dotAside = vec2((mod(middle - UTRECHT.x, 360.) - 180.) * cosCity, rowLat - UTRECHT.y);
	float touchesCity = step(length(dotAside), 3.2 * DOT);
	float land = step(.5, texture(uLand, vec2(middle / 360., .5 - rowLat / 180.)).r) * (1. - touchesCity);
	// where the dots are too small to see: the land itself, as an even tone
	float landHere = texture(uLand, vec2(x / 360., vUv.y)).r;
	float away = length(vec2((wrapped - middle) * cosLat, lat - rowLat));
	float cover = 1. - smoothstep(DOT - size * .7, DOT + size * .7, away);
	float glow = 1. - smoothstep(DOT, 2.6 * DOT, away);

	vec2 aside = vec2(mod(x - UTRECHT.x, 360.) - 180., lat - UTRECHT.y);
	float city = 1. - smoothstep(2. * DOT - size * .7, 2. * DOT + size * .7, length(vec2(aside.x * cosCity, aside.y)));

	// city lights: some of the land dots, more of them where people live (the north, between 20 and 60 degrees)
	float chance = mix(.03, .2, exp(-pow((rowLat - 38.) / 24., 2.)));
	float light = step(1. - chance, fract(sin(dot(vec2(row, column), vec2(12.9898, 78.233))) * 43758.5453));
	vec4 dots = vec4(mix(land * cover, landHere * spread, fade), city, light * cover * land * (1. - fade), land * glow * (1. - fade));
	return dots * uGlobe;
}

// The cyberpunk globe: an almost black ball with neon land, city lights, a graticule, a glowing edge and scan lines.
vec3 cyberGlobe(vec3 n, vec3 v, vec4 dots) {
	float facing = max(dot(n, v), 0.);
	float top = clamp(dot(n, normalize(vec3(-.4, .8, .5))) * .5 + .5, 0., 1.);
	vec3 c = vec3(.012, .02, .045) + vec3(.012, .04, .07) * top * top;

	// lines every 15 degrees, one pixel thin. Where the lines of longitude run together at the poles they fade out.
	float longitude = vUv.x * 360. + uLongitude;
	float latitude = (.5 - vUv.y) * 180.;
	vec2 grid = vec2(longitude, latitude) / 15.;
	vec2 width = fwidth(grid);
	vec2 line = 1. - smoothstep(width * .5, width * 1.5, abs(fract(grid + .5) - .5));
	line.x *= 1. - smoothstep(.2, .45, width.x);
	float equator = 1. - smoothstep(0., 1.5 * width.y, abs(latitude / 15.));
	c += CYAN * (max(line.x, line.y) * .16 + equator * .3);

	// the land: cyan dots with a soft glow, the city lights in magenta
	float visible = pow(facing, .35);
	c += CYAN * (dots.x * 1.5 + dots.w * .16) * visible;
	c = mix(c, MAGENTA, dots.z * visible);

	// the edge glows inside the outline, magenta below and cyan above
	vec3 tone = mix(MAGENTA, CYAN, smoothstep(-.7, .7, n.x * .6 + n.y));
	c += tone * (pow(1. - facing, 3.) * .9 + pow(1. - facing, 9.) * 2.);

	// fine scan lines that move slowly, and a broader band that rises now and then
	float scan = .5 + .5 * sin(vPosition.y * 210. - uTime * 2.);
	c *= .8 + .2 * scan;
	float rise = (vPosition.y - uOffset.y) / uScale - (fract(uTime * .12) * 3. - 1.5);
	c += CYAN * exp(-rise * rise * 40.) * .16 * visible;

	// the slices of the glitch have a color of their own
	float moved = clamp(abs(vShift) * 8., 0., 1.);
	return mix(c, c + mix(CYAN, MAGENTA, step(0., vShift)) * .35, moved);
}

// The block of the equalizer at this point, like the lights of an old stereo. rgb: its color, a: how much of it is visible.
// Between the blocks is a small gap, which grows with the equalizer.
vec4 equalizerBlock() {
	vec2 cell = vec2(vUv.x * float(uBarCount), (1. - vUv.y) * BLOCKS);
	vec2 block = min(floor(cell), vec2(float(uBarCount) - 1., BLOCKS - 1.));
	int bar = int(block.x);
	// a block is lit up to the level of its bar, and the one that the peak is on
	float lit = max(step(block.y + .5, uBars[bar] * BLOCKS), step(abs(block.y - min(floor(uPeaks[bar] * BLOCKS + .5), BLOCKS - 1.)), .5));
	vec3 tone = block.y < 7. ? uColor : block.y < 10. ? AMBER : RED;
	vec2 edge = min(fract(cell), 1. - fract(cell));
	vec2 gap = vec2(.1, .14) * vEqualizer;
	vec2 pixel = fwidth(cell);
	vec2 inside = smoothstep(gap - pixel * .5, gap + pixel * .5, edge);
	return vec4(tone, mix(UNLIT, 1., lit) * inside.x * inside.y);
}

void main() {
	// the picture comes with the points that arrive on the panel, so the branch that goes first shows it first
	float picture = uMaterial.z > 0. ? vArrived : 0.;
	vec3 v = normalize(-vPosition);
	vec3 n = normalize(vNormal);
	float inside = step(dot(n, v), 0.);
	n *= 1. - 2. * inside;

	vec2 w = vUv * vec2(190., 230.);
	float visible = 1. - smoothstep(.25, .8, max(fwidth(w.x), fwidth(w.y)));
	float weave = (sin(w.x * 6.283) * sin(w.y * 6.283)) * visible * uMaterial.y;

	// for every point, a derivative in a branch would be undefined
	vec4 block = equalizerBlock();
	// the branch of the project that is pointed at is green, up to the ball in the middle
	vec3 base = mix(mix(uColor, block.rgb, vEqualizer), uAccent, smoothstep(.02, .5, vPointed) * (1. - picture));
	// -.5: a bit sharper, like the browser shows the same image
	if (uHasPicture) base = mix(base, texture(uPicture, vUv, -.5).rgb, picture * (1. - inside));
	base *= 1. + weave * .16;
	vec4 dots = globeDots();
	base *= 1. - .45 * dots.x;

	vec3 l = normalize(vec3(-.5, .9, .65));
	float light = pow(clamp((dot(n, l) + .4) / 1.4, 0., 1.), 1.3);
	float ambient = mix(.56, .68, n.y * .5 + .5);
	// no light on the picture, so it looks the same as the image of the page
	vec3 c = base * mix(ambient + light * .46, 1., picture);

	float edge = pow(1. - max(dot(n, v), 0.), 4.);
	c += base * uMaterial.w * pow(1. - max(dot(n, v), 0.), 2.) * .55;
	c = mix(c, c * .75 + studio(reflect(-v, n)) * (.32 + .6 * edge), uMaterial.x * (1. - inside));
	c *= 1. - .45 * inside * uMaterial.x;
	float cyber = uCyber * uGlobe;
	if (cyber > 0.) c = mix(c, cyberGlobe(n, v, dots), cyber);
	c = mix(c, mix(uAccent, MAGENTA, cyber), dots.y * (1. - inside));
	// the canvas lets the page show through where the equalizer is not completely visible
	float shown = mix(1., block.a, vEqualizer);
	color = vec4(c * shown, shown);
}
