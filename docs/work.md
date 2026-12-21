# Work

The projects are in [`src/data/projects.js`](../src/data/projects.js): title, short title, slug, description, optional live link, GitHub link, image, optional video and a category (`school` or `personal`). The order is the order of the branches.

## Files

- [`src/components/Work.astro`](../src/components/Work.astro): heading, the stage (`.blob` and the list of projects) and the "More on GitHub" link.
- [`src/components/Project.astro`](../src/components/Project.astro): one project: the name as a button at its branch, a preview, the details (image or video, description, links) and a close button.
- [`src/shape/branches.js`](../src/shape/branches.js): the four branch directions of the blob. The shader draws them and the page puts the buttons at their ends, both from these numbers.
- [`src/shape/projects.js`](../src/shape/projects.js): `createProjects` opens and closes projects. [`opening.js`](../src/shape/opening.js) is the math: how far a project is open (0 = blob, 1 = the image). Only one project is open; another waits until it has closed.

## How it works

- **Without the shape** the projects are a plain list with their details and links.
- **With the shape** the blob has a branch for every project. The name of the project is a button at the end of the branch. The names stand on one line each and don't wrap. Hover or focus shows a small preview ([`.project-preview`](../src/styles/global.css), placed by CSS anchor positioning at the branch).
- A click opens the project: the blob flattens to a panel (`panel` in `stops.js`) with the image, and the video plays only while the project is in place. The close button, Escape and the second tap of a double tap bring the blob back. Focus returns to the name.
- Reduced motion: videos stay paused.

Tests: `tests/browser/work.spec.js`.
