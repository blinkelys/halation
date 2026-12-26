# Halation

Make moving colour gradients with grain, focus blur and print effects.

Plain HTML, CSS and JavaScript with WebGL 2. No dependencies and no build step.

## Run

Open `public/index.html` in a browser, or serve the folder:

    python3 -m http.server -d public

## Deploy

The `public` folder is served by a Cloudflare Worker, set up in `wrangler.jsonc`:

    npx wrangler deploy

## Use

Pick a style and colours in the right-hand panel, then adjust shape, motion, focus, grain and effects. Drag on the image to place the sharp area. Settings are kept in the browser.

| Key | Action |
| --- | --- |
| F | Open or close full view |
| Esc, or browser Back | Close full view |
| R | Shuffle |
| Space | Pause or play |
| S | Save PNG |

## Code

- `public/src/shaders.js`: gradient shader and finishing shader
- `public/src/renderer.js`: WebGL setup and the two drawing passes
- `public/src/settings.js`: styles, palettes and slider definitions. Add a slider by adding a row and using its key as a uniform.
- `public/src/app.js`: panel, full view and shortcuts
