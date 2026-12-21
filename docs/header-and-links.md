# Header and links

## Header

[`Header.astro`](../src/components/Header.astro) has the name ("Portfolio", link to `#intro`) and a `nav` with Work, Other interests and Contact. It is `position: absolute`, so it scrolls away and text never slides under it.

The header is a **container** (`container-type: inline-size`). A container query `@container (width < 25.25rem)` stacks the links in a column at the right edge when the name and the links no longer fit next to each other. It is in `rem`, so it also works with bigger text. Links never wrap their words (`white-space: nowrap`) and are at least 2.75rem high. Tests: `tests/browser/header.spec.js`.

## Links

Rules in [`src/styles/global.css`](../src/styles/global.css):

- **No underline at rest.** A link has the color of its text. On hover an accent line is drawn from the left. It is a `background` gradient and not an underline, because an underline can't move. `.link-line` does the same for the name inside a project button.
- **Focus ring**: `:focus-visible` has a 2px accent outline. At rest the outline is transparent and 6px away, so on focus it moves in to 3px, with rounded corners (4px).
- **Reduced motion**: both transitions only run under `prefers-reduced-motion: no-preference`.
- **Print and forced colors**: the background line becomes a normal 1px underline and the system draws the ring.
- Apple Music links are an arrow (see [Music](music.md)).

Tests: `tests/browser/links.spec.js`.
