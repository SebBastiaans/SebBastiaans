# Design: My world, the work blob and the burnout

Status: approved by Seb on 2026-12-20. Adds to and partly replaces the [living shape design](2026-12-20-living-shape-portfolio-design.md).

## Intent

The shape should mean something, instead of being a sphere that moves over the page. It becomes **Seb's world**: a globe that slowly turns. His work grows out of it, and after that his music, clothing and cars.

## What changes

| Section | Now | New |
| --- | --- | --- |
| Intro, About | Plain sphere | Turning globe called "My world", cyberpunk on hover |
| About | Profile photo and list | Only the list, next to the globe |
| Work | 8 projects below each other | 4 projects, as the branches of a blob |
| Work | "Pause videos" button | Gone. A video only plays in a project you opened |
| Cars to Contact | The car becomes a small sphere | The car does a burnout, drives off the screen and leaves tyre marks. No shape at Contact |

Tech stack, music, clothing and cars stay as they are. So do dark mode, the type and the colors of the page.

**Not in this version:** pages or urls per project, more than one open project, dragging the globe, the car from Blender (it can replace the current one later without changing this design).

## 1. My world

**Calm globe**
- Same size and places as the sphere now. Light stone, with the land as fine dots that are spread evenly over the globe. Oceans stay empty.
- One green dot marks Utrecht.
- It turns slowly by itself: one full turn in 60 seconds, eastwards like the real earth. It starts with Europe in front, so Utrecht is visible right away.
- The label "My world" is next to the globe in the intro, as small text in the page. It isn't a heading: the name stays the most important.

**Cyberpunk globe**
- With the mouse on the globe, only the globe changes, in about 0.4 seconds: almost black surface, neon cyan land, magenta city lights, thin lines of longitude and latitude, a glowing edge and fine scan lines. The page around it stays calm.
- One short glitch at the start: a few horizontal slices shift for 0.25 seconds. It doesn't repeat, so nothing keeps flashing.
- It turns a bit faster while it is on, and goes back when the mouse leaves.
- On a phone a tap on the globe switches it on and off. "My world" is a real button that does the same, so it also works with a keyboard and a screen reader (`aria-pressed`).

## 2. Work

**Closed**

```
 Work
 A few projects I'm proud of.

        Q42 and Teylers Museum ●      ● For the plot
                                \    /
                                 (  )
                                /    \
                     Squad page ●      ● Automated AI trade tool

 More on GitHub
```

- The globe loses its dots and grows into an organic blob with four branches that moves very slowly.
- At the end of every branch is the name of the project, as a real button. Hovering or focusing it makes that branch longer and green.
- Under 800px the blob is smaller, at the top, and the four buttons are below it in a list. Pressing one opens its branch.

**Open**

```
 ┌───────────────────────────┐   For the plot            × Close
 │                           │   Personal
 │       image or video      │   A tool to keep track of your
 │                           │   trips with friends…
 └───────────────────────────┘   Visit site   GitHub
```

- The chosen branch opens first and pulls the rest of the blob along, until the whole shape is the image of the project. The real image then takes over, like it does now, so it stays sharp.
- Next to it, or below it on a phone: title, school or personal, description, live site and GitHub.
- "Close" or Escape turns it back into the blob. Scrolling on to another section closes it too.
- A video starts when the project is open, muted and on a loop, and stops when it closes.
- Focus moves to the title when it opens and back to the button of the project when it closes.

**The projects**, in this order: Q42 and Teylers Museum, Squad page, For the plot, Automated AI trade tool. The squad page is the first one (NodeJS, `team-squad-page.png`), not the later one in SvelteKit. The buttons use the short names of the sketch. "More on GitHub" links to the profile. The other four projects, with their images and videos, leave the site and stay in git.

**On to the tech stack:** the blob flattens into the line above the list.

## 3. The car does a burnout and drives off

Scrolling from Cars to Contact plays this, in three steps:

1. **Burnout.** The car stays in its place. The back goes down a little and swings from side to side, and smoke grows from the back wheels. Two dark tyre marks appear under them.
2. **Off.** The car shoots away to the right, nose first, and leans back. The two marks grow behind it, with a slight wave at the start where the back was swinging, and straight after that. Its shadow goes with it.
3. **Gone.** The car is completely off the screen before the Contact text is in its place. The smoke gets thinner and disappears. The marks stay.

- **The tyre marks belong to the page.** They lie on the ground where the car stood and run to the right edge of the screen. They scroll along with the page, above Contact, and never lie behind text.
- **Scroll decides how far the car is, time moves the smoke and the swinging.** If the visitor stops halfway, the car stays there and the wheels keep smoking. Scrolling back brings the car back and takes the marks away again.
- The smoke is soft and light grey, in the calm style of the page. It has no sound.
- At Contact no shape, car or smoke is drawn and the loop stops.

## For everyone

| Situation | What the visitor gets |
| --- | --- |
| No JavaScript or no WebGL2 | The four projects below each other with image, text and links. No "My world" button and no buttons that do nothing |
| Reduced motion | The globe stands still with Europe in front. The cyberpunk look appears without fade, glitch or scan movement. Projects open at once, with the image instead of the video. The car leaves without smoke or swinging, the marks are there |
| WebGL context is lost | Work becomes the plain list, and the blob returns when the context does |
| Image of a project doesn't load | The shape opens in its own color, text and links work |

## Approaches

| Choice | Options | Chosen |
| --- | --- | --- |
| Blob | The same sheet of points with four bulges / a separate 3D blob / SVG | **The same sheet.** The globe can then really grow into it, and the branch into the image. Branches can't split again, which isn't needed for four projects |
| Opening a project | The shape becomes the image, in place / a window over the page | **In place.** Keeps one story and reuses the landing that exists now |
| Turning | Move the map over the sphere / rotate the sphere | **Move the map.** The seam stays at the back, so unfolding keeps working at every moment |
| Tyre marks | In the page, as a drawing that grows with the scroll / in WebGL | **In the page.** They scroll along exactly, stay sharp and need no loop at Contact |
| Smoke | About 40 soft round clouds in WebGL / a video / many small particles | **Soft clouds.** Cheap enough for a phone, and they fit the calm style |
| Land | Small black and white map / thousands of points / photo texture | **Small map**, at most 15 KB. The shader draws the dots, so they're sharp at every size |

## How it is built

- **Map:** made once from Natural Earth (public domain) with a small script in the repository. The result is a black and white image in `src/assets/`. Place on the map: `longitude = (u - .5) * 360`, `latitude = (.5 - v) * 180`, plus the turn. Utrecht is at 52.09, 5.12.
- **Stops:** `intro, about, work, stack, music, clothing, cars, contact`. `work-first` and `work-last` disappear, and with them the code for landing while scrolling.
- **New form `branches`:** the sphere with four bulges. The directions are data, in one place, shared by the shader and the position of the buttons, so a name is always at the end of its branch.
- **Two kinds of progress:** scrolling decides the section, and a new value from 0 to 1 decides how far a project is open. Opening only works while the shape rests at Work.
- **Cyberpunk** is one value from 0 to 1 in the material of the globe. The page checks whether the mouse is inside the circle of the globe, because the canvas is behind the page.
- **Contact** is a stop without a shape: the car with a place right of the screen. When the car and the smoke are gone the loop stops.
- **Burnout:** one value from 0 to 1 from the scroll decides the three steps. The place of the car, the place of the smoke and the length of the marks all come from it, so they always fit together. The car has no wheels of its own, only arches, so the spinning shows in the smoke and the swinging. The car from Blender can add turning wheels later.

Speed limits stay the same: 60 fps on a laptop, JavaScript at most 20 KB compressed.

## Testing

- **Unit:** the turn over time, place on the map of Utrecht, the mouse inside and outside the globe, directions of the branches against the buttons, the steps of the burnout, and the new stops.
- **Browser, at 1440×900 and 390×844:** the globe turns and stands still with reduced motion; hover, tap and keyboard switch the cyberpunk look; every project opens and closes with mouse, keyboard and Escape, with the right focus; scrolling away closes it; a video only plays while open; the opened shape lies exactly on the image; the tyre marks start under the back wheels, end at the edge of the screen, touch no text and disappear when scrolling back; nothing is drawn at Contact; everything is readable without JavaScript and without WebGL2.
- **By eye, with Seb:** both globes, the movement of the blob, and the burnout.
