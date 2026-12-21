# Contact

[`Contact.astro`](../src/components/Contact.astro) is the last stop. It has a list of links: Instagram, GitHub, LinkedIn, WhatsApp and the email address itself as a `mailto:` link, so it can be read and copied. Add or change a link in the `links` array at the top of the file. Links are at least 2.75rem high.

## Theme toggle

[`ThemeToggle.astro`](../src/components/ThemeToggle.astro) is a button with a half filled circle. It is `hidden` until JavaScript runs, because it does nothing without it.

- A click switches between light and dark. It starts from the chosen theme, or from `prefers-color-scheme` when nothing was chosen.
- The choice goes in `localStorage` (`theme`) and in `data-theme` on `<html>`. If storage is blocked the choice just isn't remembered.
- An inline script in [`Page.astro`](../src/layouts/Page.astro) sets `data-theme` before the page is drawn, so there is no flash of the wrong colors.
- It sends a `themechange` event, so the shape takes the color of the new theme.
- The text names the other mode ("Dark mode" or "Light mode"), so there is no `aria-pressed`.

Tests: `tests/browser/contact.spec.js`, `controls.spec.js`.
