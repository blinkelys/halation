# Halation

Make moving colour gradients with grain, focus blur and print effects.

Plain HTML, CSS and JavaScript with WebGL 2. No dependencies and no build step.

## Run

Open `public/index.html` in a browser, or serve the folder:

    python3 -m http.server -d public

## Deploy

The `public` folder is served by a Cloudflare Worker, set up in `wrangler.jsonc`:

    npx wrangler deploy

Online saving uses a small Worker (`worker/index.js`) and a D1 database. Cloudflare Access protects `/api` only, so the rest of the site is public. Who may sign in is set in the Access application called Halation. For your own copy, create a database with `worker/schema.sql`, an Access application for `/api`, and update the ids in `wrangler.jsonc`.

## Use

Pick a style and colours in the right-hand panel, then adjust shape, motion, focus, grain and effects. Drag on the image to place the sharp area. Settings are kept in the browser. Double-click a slider to reset it, or the image to reset the sharp area.

### Shows

The Show tab runs saved looks as cues:

- A project holds any number of sequences, and a sequence holds cues in order.
- A cue is a saved look or a black. Each has a fade time. Set a hold time to move on automatically, or leave it empty to wait for Go.
- Looks with the same style and number of colours morph into each other. Others crossfade.
- Blackout fades the output to black without changing the cue.
- Pause also holds automatic cues.

Projects are always saved in the browser. Sign in from the Show tab to save them online as well and open them on other computers. If two browsers changed the same project, both versions are kept.

| Key | Action |
| --- | --- |
| F | Open or close full view |
| Esc, or browser Back | Close full view |
| R | Shuffle |
| Space | Pause or play |
| S | Save PNG |
| Right, Page Down | Next cue |
| Left, Page Up | Previous cue |
| B or . | Blackout |

## Code

- `public/src/shaders.js`: gradient shader and finishing shader
- `public/src/renderer.js`: WebGL setup and the two drawing passes
- `public/src/settings.js`: styles, palettes and slider definitions. Add a slider by adding a row and using its key as a uniform.
- `public/src/player.js`: fades between looks, and black levels
- `public/src/show.js`: projects, sequences, cues and the Show tab
- `public/src/sync.js`: online saving
- `public/src/app.js`: panel, full view and shortcuts
