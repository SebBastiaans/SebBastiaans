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
out vec4 color;

// a photo studio: soft light from above, and strips of light that slide along
vec3 studio(vec3 r) {
	float sky = smoothstep(-.35, .9, r.y);
	float top = smoothstep(.5, .62, r.y) * smoothstep(.98, .84, r.y);
	float d = r.x + r.y * .35 - uSweep;
	float strip = smoothstep(.16, .06, abs(d)) + .5 * smoothstep(.07, .03, abs(d + .38));
	return vec3(.04 + .26 * sky) + vec3(.4) * top + vec3(.9) * strip * smoothstep(-.1, .3, r.y);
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

	vec3 l = normalize(vec3(-.5, .9, .65));
	float light = pow(clamp((dot(n, l) + .4) / 1.4, 0., 1.), 1.3);
	float ambient = mix(.56, .68, n.y * .5 + .5);
	// no light on the picture, so it looks the same as the image of the page
	vec3 c = base * mix(ambient + light * .46, 1., uMaterial.z);

	float edge = pow(1. - max(dot(n, v), 0.), 4.);
	c += base * uMaterial.w * pow(1. - max(dot(n, v), 0.), 2.) * .55;
	c = mix(c, c * .75 + studio(reflect(-v, n)) * (.32 + .6 * edge), uMaterial.x * (1. - inside));
	c *= 1. - .45 * inside * uMaterial.x;
	color = vec4(c, 1.);
}
