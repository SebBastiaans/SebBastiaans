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

    function toggle() {
        open = !open;
    }
</script>

<!-- a bento grid of the tech stack: the bigger the tile, the better I master it. Data and shapes in src/lib/tech-stack.js -->
<section id="tech-stack" aria-labelledby="tech-stack-title">
    <h2 id="tech-stack-title">Tech stack</h2>
    <p class="tech-stack-intro">The bigger the tile, the better I know it.</p>

    <div class="tech-stack">
        <ul id="tech-stack-list" class:collapsed={enhanced && !open}>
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
    corner-shape: squircle;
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
    /* half a cell (the pill is one cell high) instead of 999px: then the hover can animate it smoothly */
    border-radius: calc(var(--stack-cell) / 2);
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

/* hover: the corners change. A tile gets corners as round as half a cell, a pill gets the normal corners of a tile */
.tile:hover{
    border-radius: calc(var(--stack-cell) / 2);
}

[data-shape="pill"]:hover{
    border-radius: 1.25rem;
}

@media (prefers-reduced-motion: no-preference) {
    .tile{
        transition: border-radius .25s ease;
    }
}
</style>
