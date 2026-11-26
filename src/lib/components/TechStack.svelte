<script>
    import { onMount } from 'svelte';
    import { techStack, withShapes, shapeSpans, levelLabels } from '$lib/tech-stack.js';

    // in the order of the list in tech-stack.js
    const items = withShapes(techStack);

    // these tiles are filled with the primary color, and these few have a border: now and then,
    // without a pattern you can see. The rest is a plain white tile on the grid paper
    const filled = new Set(['CSS', 'Svelte', 'Figma', 'Shopify', 'Git']);
    const bordered = new Set(['GitHub', 'Node.js', "REST API's", 'Lovable', 'Nunjucks']);

    // on mobile the grid starts collapsed, with a round arrow button to open it. Only after the JavaScript has loaded:
    // without it the whole grid is visible and there is no button that does nothing
    let enhanced = $state(false);
    let open = $state(false);
    onMount(() => enhanced = true);

    let list;

    function toggle() {
        if (!open) slapHiddenTiles();
        open = !open;
    }

    // when the grid opens, the tiles that were hidden get slapped onto the page one after another:
    // they come in big, tilted and see-through, hit the grid and bounce back a bit
    function slapHiddenTiles() {
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

        // hidden: starts in the fade or below it (55% of the collapsed grid, the mask-image in the styles)
        const grid = list.getBoundingClientRect();
        const visibleUntil = grid.top + grid.height * .55;
        const hiddenTiles = [...list.children]
            .map(tile => ({ tile, box: tile.getBoundingClientRect() }))
            .filter(({ box }) => box.top > visibleUntil)
            // in the order you see them, top to bottom and left to right: with grid-auto-flow: dense the HTML order is different
            .sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left)
            .map(({ tile }) => tile);

        hiddenTiles.forEach((tile, index) => {
            // every other one tilts the other way, like the hover
            const tilt = index % 2 ? 8 : -8;
            tile.animate([
                // falling: faster and faster towards the grid
                { scale: 1.6, rotate: `${tilt}deg`, opacity: 0, easing: 'cubic-bezier(.5, 0, .75, 0)' },
                // the hit: a bit too small and tilted back, then it settles slowly
                { scale: .94, rotate: `${tilt / -4}deg`, opacity: 1, offset: .6, easing: 'ease-out' },
                { scale: 1, rotate: '0deg', opacity: 1 }
            ], {
                duration: 400,
                delay: index * 45,
                // during the delay the tile is still invisible, otherwise it shows and then jumps big
                fill: 'backwards'
            });
        });
    }
</script>

<!-- a bento grid of the tech stack: the bigger the tile, the better I master it. Data and shapes in src/lib/tech-stack.js -->
<section id="tech-stack" aria-labelledby="tech-stack-title">
    <h2 id="tech-stack-title">Tech stack</h2>
    <p class="tech-stack-intro">The bigger the tile, the better I know it.</p>

    <div class="tech-stack">
        <ul id="tech-stack-list" bind:this={list} class:collapsed={enhanced && !open}>
            {#each items as { name, logo, svg, level, shape } (name)}
                {@const [columns, rows] = shapeSpans[shape]}
                <li class="tile" data-shape={shape} class:filled={filled.has(name)} class:bordered={bordered.has(name)}
                    class:text-only={!logo && !svg}
                    style:grid-column="span {columns}" style:grid-row="span {rows}"
                    title={shape === 'small' ? name : undefined}>
                    {#if logo}
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={logo.path}/></svg>
                    {:else if svg}
                        <span class="own-logo" aria-hidden="true">{@html svg}</span>
                    {/if}
                    <!-- small tiles only show the logo, the name is still there for screen readers -->
                    <span class="name" class:visually-hidden={shape === 'small'}>{name}</span><span class="visually-hidden">, {levelLabels[level]}</span>
                </li>
            {/each}
        </ul>

        {#if enhanced}
            <!-- only visible below 600px, see the styles -->
            <button class="stack-toggle" aria-expanded={open} aria-controls="tech-stack-list" onclick={toggle}>
                <span class="visually-hidden">{open ? 'Show less of the tech stack' : 'Show the whole tech stack'}</span>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
            </button>
        {/if}
    </div>
</section>

<style>
.tech-stack{
    /* cqi below is the width of this div, so the cells always fill the width exactly */
    container-type: inline-size;
}

.tech-stack-intro{
    margin-bottom: 1rem;
}

ul{
    /* 4 columns on small screens, 8 from 600px, 13 from 900px. A cell is square: the width divided over the columns.
       13 because the 25 tiles together are 51 cells: that's 4 full rows of 13 with only one empty cell */
    --stack-columns: 4;
    --stack-gap: .625rem;
    --stack-cell: calc((100cqi - (var(--stack-columns) - 1) * var(--stack-gap)) / var(--stack-columns));
    display: grid;
    grid-template-columns: repeat(var(--stack-columns), var(--stack-cell));
    grid-auto-rows: var(--stack-cell);
    /* fills the gaps with later tiles that fit, so the grid looks mixed up and has no holes */
    grid-auto-flow: dense;
    gap: var(--stack-gap);

    @container (width >= 600px){
        --stack-columns: 8;
    }

    @container (width >= 900px){
        --stack-columns: 13;
    }
}

/* mobile: the grid is cut off after a few rows and fades out, the round arrow on top of the fade opens it.
   From 600px the whole grid is visible and the button is hidden */
ul{
    @container (width < 600px){
        /* height: auto can be animated, in browsers that don't support it the grid just jumps open */
        interpolate-size: allow-keywords;

        &.collapsed{
            /* 5.5 rows of cells: half a row is cut off, so you can see there's more */
            --rows: 5.5;
            height: calc(var(--stack-cell) * var(--rows) + var(--stack-gap) * (var(--rows) - 1));
            overflow: clip;
            mask-image: linear-gradient(black 55%, transparent);
        }

        @media (prefers-reduced-motion: no-preference) {
            transition: height .4s ease;
        }
    }
}

.stack-toggle{
    display: none;

    @container (width < 600px){
        display: grid;
        place-items: center;
        width: 3rem;
        height: 3rem;
        margin: 1rem auto 0;
        border: none;
        border-radius: 50%;
        background: var(--color-primary);
        color: var(--color-background);
        cursor: pointer;

        /* collapsed: on top of the fade at the bottom of the grid */
        .collapsed + &{
            position: relative;
            margin-top: -2.5rem;
        }

        &:focus-visible{
            outline: 3px solid var(--color-text);
            outline-offset: 2px;
        }
    }

    svg{
        width: 1.25rem;
        height: 1.25rem;
        fill: none;
        stroke: currentColor;
        stroke-width: 2;
        stroke-linecap: round;
        stroke-linejoin: round;
    }

    /* open: the arrow turns and points up */
    &[aria-expanded="true"] svg{
        rotate: 180deg;
    }

    @media (prefers-reduced-motion: no-preference) {
        svg{
            transition: rotate .2s;
        }
    }
}

.tile{
    /* the screen reader text in the tile (.visually-hidden, position: absolute) stays inside the tile.
       Without it, that text belongs to an element higher up: the overflow: clip of the collapsed grid doesn't cut it off,
       and the hidden tiles made the page longer, with an empty space at the bottom */
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: .5rem;
    min-width: 0;
    padding: .5rem;
    /* no border, only the .bordered ones: a plain white tile on the grid paper is enough */
    border: 2px solid transparent;
    border-radius: 1.25rem;
    background: var(--color-background);
    color: var(--color-text);
    font-family: inter, sans-serif;
    line-height: 1.1;
    text-align: center;
    overflow: hidden;

    svg,
    .own-logo{
        flex: none;
        width: calc(var(--stack-cell) * .5);
        height: calc(var(--stack-cell) * .5);
    }

    /* every logo in the text color of its tile (black, light in dark mode, or the background color on a filled tile),
       so they look consistent instead of 25 brand colors next to each other */
    svg{
        fill: currentColor;
    }

    /* own logos come in with {@html}, so the scoped svg rule above doesn't reach them: :global */
    :global(.own-logo svg){
        width: 100%;
        height: 100%;
        fill: currentColor;
    }
}

.filled{
    background: var(--color-primary);
    color: var(--color-background);
}

.bordered{
    border-color: var(--color-primary);
}

/* the big ones: logo above the name */
[data-shape="square"],
[data-shape="wide"]{
    flex-direction: column;
    font-size: 1.125rem;
    font-weight: 600;

    svg,
    .own-logo{
        width: calc(var(--stack-cell) * .8);
        height: calc(var(--stack-cell) * .8);
    }
}

[data-shape="pill"]{
    border-radius: 999px;
    font-size: .875rem;

    svg,
    .own-logo{
        width: calc(var(--stack-cell) * .45);
        height: calc(var(--stack-cell) * .45);
    }
}

/* one column wide: logo above a small name */
[data-shape="tall"]{
    flex-direction: column;
    font-size: .7rem;
}

/* no logo: the name is the logo */
.text-only{
    font-weight: 700;
    font-size: 1rem;
}

/* playful: a tile tilts a bit and grows on hover, every other one the other way.
   with rotate and scale, every tile keeps its own place in the grid */
@media (prefers-reduced-motion: no-preference) {
    .tile{
        transition: rotate .2s, scale .2s;

        &:hover{
            /* above its neighbours while it's bigger (.tile is already position: relative) */
            z-index: 1;
            scale: 1.05;
            rotate: -2deg;
        }

        &:nth-child(even):hover{
            rotate: 2deg;
        }
    }
}
</style>
