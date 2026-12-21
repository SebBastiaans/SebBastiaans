# Design: water, project previews, principles, equalizer and the real car

Status: approved by Seb on 2026-12-20. Adds to the [living shape](2026-12-20-living-shape-portfolio-design.md) and [my world](2026-12-20-my-world-and-work-blob-design.md) designs.

## Intent

The page works. These changes make it more Seb's own: the blob behaves like something real, the work shows itself sooner, the visitor learns how Seb builds, the music gets its equalizer back, and the car is Seb's own car.

## 1. The blob falls like water

On the way from Work to Tech stack, driven by the scroll:

1. The blob lets go, pulls its branches in and stretches into a drop while it falls. It turns glossy, like water.
2. It hits the ground at the height of the line. It splashes flat: a low rim runs outwards and two or three rings follow it.
3. The rings die out while the puddle gets wider and thinner, until it is the thin line that Tech stack has now.

- It falls next to the heading of Tech stack and never behind text. Scrolling back plays it in reverse.
- It stays one sheet, so there are no loose drops flying around.
- If the visitor stops during the splash, the surface keeps rippling softly.

## 2. A preview of the project

```
 ┌─────────┐  Q42 and            \     /            ┌─────────┐
 │  photo  │  Teylers Museum ●    (   )    ● For    │  photo  │
 └─────────┘                     /     \   the plot └─────────┘
```

- Hovering a project name shows its image next to it, on the outside. It fades in within .2 seconds and slides a few pixels away from the name. Keyboard focus does the same.
- Only on screens from 1200px wide with a mouse. A phone or tablet has no hover, and downloads nothing extra.
- The image is about 14rem wide. To make room, long names may take two lines.
- The preview is decoration: not clickable and hidden from screen readers, because the opened project has the same image.

## 3. How I build: RAPPE

Below the list of Tech stack, with the heading "How I build". Four columns, two on a tablet and one on a phone. Every column has its letters large and thin in the accent color, the name and a short text. No boxes around them, at most a thin line between.

| | | |
| --- | --- | --- |
| **R** | Responsive | I always build mobile first. From there the layout grows with the space a component gets, and follows the settings of the visitor. |
| **A** | Accessible | Semantic HTML, everything reachable by keyboard and enough contrast. I work with WCAG 2.2, so everyone can use it. |
| **P** | Performant | Small files and few requests. I agree on a limit for size and loading time, and measure if I stay below it. |
| **PE** | Progressively enhanced | The HTML works by itself. CSS and JavaScript make it better, so the core stays when one of them fails. |

A screen reader hears the names and not the loose letters.

## 4. Buttons without borders

- **Play and pause:** a round solid disc in the accent color with a play or pause icon, and the word next to it. The disc grows a little on hover.
- **Dark and light mode:** a small circle that is half filled, with the text next to it, in the style of "My world". The circle turns over when the theme changes.
- Both stay real buttons of at least 44px high, with a visible focus ring.

## 5. The equalizer

- A switch next to the play button: **Wave** or **Equalizer**. Two radio buttons, like in the first version of the site. The choice stays while the page is open.
- With Equalizer the sheet stands up and splits into 16 bars (10 on a phone), made of small blocks like on an old stereo: green at the bottom, amber above it and red at the top. Above each bar one block stays up for a moment and then drops.
- Bass on the left, high sounds on the right. It uses the measuring from the first version: its own analyser, bars spread per octave, a bit extra for high sounds, up at once and down slowly.
- Without music the lowest blocks glow softly and move a little. With reduced motion the bars stand still at different heights.
- From the equalizer the shape flows on to Clothing the same way as from the wave.

## 6. The real car

Seb's own burgundy coupe from Blender replaces the car made with a formula.

- **From fabric to car:** the cloth of Clothing becomes a cover that falls exactly over the car. Then the real car appears from nose to tail, with paint, windows, chrome and wheels.
- **Burnout:** like it is now, but the back wheels really spin, the front wheels stand still until the car leaves, and then all four turn. The smoke and the marks come from the real tyres.
- It keeps its burgundy. It's the only strong color on the page besides the globe, and that makes it the highlight.
- **Files:** the newest model, `Coupe-scroll/assets/car.glb` (17:13, with the wider white bands), and `Phase-2/car-positions.bin` for the cover. A script makes one small file of each for the site: about 330 KB for the car and 50 KB for the cover. The sources stay in Seb's Blender folder; a copy of the GLB isn't committed.
- **Loading:** only when the visitor reaches Music, so the start of the page doesn't get slower. Until the model is there, or when it fails, the current car does everything.
- Codex's preview uses a 3D library. The site doesn't: the existing renderer gets one extra part for this model.

## 7. "My world" at the bottom right of the globe

- The button moves to the bottom right, just outside the edge of the globe. Under 800px it lines up with the right side of the page there.
- It now scrolls with the page while the globe stays, so it slides over the globe. From now on it keeps its place next to the globe, and fades out as soon as the globe leaves for About. Scrolling back to the top brings it back.
- Hovering or tapping the globe itself still works at About.

## 8. The scroll line

- A thin vertical line at the bottom right of the screen, 2px wide and about 5rem high, in the text color. It's the standing version of the line at Tech stack.
- At the top of the page it's complete. Scrolling down cuts it off from top to bottom, and at the very bottom of the page it's gone. Scrolling back up makes it grow again.
- It stays in its place, at the edge of the page, where it touches no text. Screens narrower than 800px get a shorter one, about 3rem, in the margin.
- It's decoration: not clickable and hidden from screen readers. It follows the scroll exactly, also with reduced motion, because the visitor moves it.
- It works without WebGL2. Where the browser can link it to the scroll in CSS it needs no JavaScript; in other browsers a few lines of script do the same, and without JavaScript it isn't shown.

## For everyone

| Situation | What the visitor gets |
| --- | --- |
| No JavaScript or no WebGL2 | RAPPE is there. No switch, no previews, no buttons that do nothing |
| Reduced motion | No falling, splash, spinning or moving bars. The preview appears without sliding |
| Data saver is on | The model isn't downloaded, the current car stays |

## Approaches

| Choice | Options | Chosen |
| --- | --- | --- |
| Water | The same sheet with a splash as a formula / loose drops / a real water simulation | **The same sheet.** Follows the scroll both ways and stays fast |
| Equalizer | The same sheet as bars / bars in HTML / letters as bars, like the first version | **The same sheet.** The wave can then really change into it |
| Car | Cover first and then the model / only the model / only the cover with a car look | **Cover first.** The fabric flows into it, and the real car has all its details |
| Model | An own small format / the GLB with a 3D library | **Own format.** 330 KB instead of 960 KB plus a library |

## Limits

60 fps on a laptop. JavaScript at most 25 KB compressed (was 20 KB, it is 16.5 KB now). The scroll line may not slow down scrolling. Car and cover together at most 400 KB, not part of the first load.

## Testing

- **Unit:** the steps of the fall, the bands of the equalizer, falling blocks, turning wheels, and the script for the model.
- **Browser, wide and narrow:** the splash touches no text and ends as the line; previews only with a mouse on a wide screen and never over text; the switch with mouse and keyboard, with and without music; no model downloaded before Music; the current car when the model fails; the marks under the real tyres; everything without JavaScript and WebGL2.
- **Also in the browser:** the "My world" button never touches the globe at any scroll position; the scroll line is complete at the top, half at the middle, gone at the bottom, and over no text at every stop, wide and narrow.
- **By eye, with Seb:** the splash, the equalizer, the buttons and the car.

## Second round from Seb (after Tasks 1 and 2)

These replace earlier choices where they differ:

1. The "My world" button is removed. The cyberpunk world only comes with a mouse hover over the globe; touch and keyboard don't get it, and that is fine.
2. From Work to Tech stack the blob keeps its Work form (the X) instead of becoming a drop. It still falls like water and splashes flat into the line.
3. The principles in "How I build" lose their big letter.
4. The play button gets no background color, only a thin border in the text color around the icon.
5. The shape at Music is not in the accent color, also not as an equalizer.

## Third round from Seb: Other interests

**Intent.** Music, Clothing and Cars are Seb's personal side, apart from work and tech stack. They should read as one group: "Other interests".

**Approaches.** (A) One heading above the three, the three become sub-headings, each keeps its own screen and its own form of the shape. (B) The three side by side in one screen: the one shape can't be in three places, so the equalizer, the cloth and the burnout would need a new design. Seb chose A.

**Design.**
- A big heading "Other interests" (level 2, the size of the other section headings) with one line under it: "Things I love outside of code." (my call; Seb may rewrite it). It sits at the top of the Music screen, directly above Music. No extra screen, no extra scroll distance, no new stop: the shape goes from Tech stack to Music as now.
- Music, Clothing and Cars get a level 3 heading in the middle text size (the size of "Masters it well" in Tech stack). Their text, controls, forms and the burnout stay as they are.
- The menu item "Interests" becomes "Other interests" and goes to the new heading.
- The stops stay `intro, about, work, stack, music, clothing, cars, contact`.

**Left to the builder.** The exact markup, as long as the heading outline is right (h2 "Other interests" with h3 Music, Clothing, Cars below it), the scroll layout and the reload placement stay as they are, and the shape covers no text at rest or on the way from Tech stack to Music.
