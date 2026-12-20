#version 300 es
precision highp float;
in vec3 vPosition;
in vec3 vNormal;
in vec2 vUv;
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
out vec4 color;

// degrees between the rows of dots
const float STEP = 1.8;
// radius of a dot, in degrees
const float DOT = .54;
// longitude and latitude of Utrecht, the same place as UTRECHT in globe.js
const vec2 UTRECHT = vec2(5.12, 52.09);

// a photo studio: soft light from above, and strips of light that slide along
vec3 studio(vec3 r) {
	float sky = smoothstep(-.35, .9, r.y);
	float top = smoothstep(.5, .62, r.y) * smoothstep(.98, .84, r.y);
	float d = r.x + r.y * .35 - uSweep;
	float strip = smoothstep(.16, .06, abs(d)) + .5 * smoothstep(.07, .03, abs(d + .38));
	return vec3(.04 + .26 * sky) + vec3(.4) * top + vec3(.9) * strip * smoothstep(-.1, .3, r.y);
}

// The land as fine dots: rows of equal latitude, with fewer dots per row towards the poles, so they are spread evenly.
// A dot is on or off by the map at its middle. x: the land. y: Utrecht.
// The map moves, not the sphere: its longitude is the one of the grid plus the turn.
vec2 globeDots() {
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
	float middle = (floor(wrapped / cell - shift) + .5 + shift) * cell;

	// a degree on the screen is a pixel wide: the dots fade into an even tone where they get too small
	vec2 pixel = fwidth(vec2(x, lat));
	float size = max(pixel.x * cosLat, pixel.y);
	float fade = smoothstep(.5, 1.2, size / DOT);
	float spread = 3.14159 * DOT * DOT / (STEP * STEP);

	float land = step(.5, texture(uLand, vec2(middle / 360., .5 - rowLat / 180.)).r);
	// where the dots are too small to see: the land itself, as an even tone
	float landHere = texture(uLand, vec2(x / 360., vUv.y)).r;
	float away = length(vec2((wrapped - middle) * cosLat, lat - rowLat));
	float cover = 1. - smoothstep(DOT - size * .7, DOT + size * .7, away);

	vec2 aside = vec2(mod(x - UTRECHT.x, 360.) - 180., lat - UTRECHT.y);
	float city = 1. - smoothstep(2. * DOT - size * .7, 2. * DOT + size * .7, length(vec2(aside.x * cos(radians(UTRECHT.y)), aside.y)));
	return vec2(mix(land * cover, landHere * spread, fade), city) * (uHasLand ? uGlobe : 0.);
}

void main() {
	vec3 v = normalize(-vPosition);
	vec3 n = normalize(vNormal);
	float inside = step(dot(n, v), 0.);
	n *= 1. - 2. * inside;

	vec2 w = vUv * vec2(190., 230.);
	float visible = 1. - smoothstep(.25, .8, max(fwidth(w.x), fwidth(w.y)));
	float weave = (sin(w.x * 6.283) * sin(w.y * 6.283)) * visible * uMaterial.y;

	vec3 base = uColor;
	// -.5: a bit sharper, like the browser shows the same image
	if (uHasPicture) base = mix(base, texture(uPicture, vUv, -.5).rgb, uMaterial.z * (1. - inside));
	base *= 1. + weave * .16;
	vec2 dots = globeDots();
	base *= 1. - .45 * dots.x;

	vec3 l = normalize(vec3(-.5, .9, .65));
	float light = pow(clamp((dot(n, l) + .4) / 1.4, 0., 1.), 1.3);
	float ambient = mix(.56, .68, n.y * .5 + .5);
	// no light on the picture, so it looks the same as the image of the page
	vec3 c = base * mix(ambient + light * .46, 1., uMaterial.z);

	float edge = pow(1. - max(dot(n, v), 0.), 4.);
	c += base * uMaterial.w * pow(1. - max(dot(n, v), 0.), 2.) * .55;
	c = mix(c, c * .75 + studio(reflect(-v, n)) * (.32 + .6 * edge), uMaterial.x * (1. - inside));
	c *= 1. - .45 * inside * uMaterial.x;
	c = mix(c, uAccent, dots.y * (1. - inside));
	color = vec4(c, 1.);
}
