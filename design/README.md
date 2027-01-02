# Design palette

Every look approved for Assist, on one set of buttons. Nothing here runs in the app, it is the model to port from.

```
node design/build.mjs
```

writes `design/palette.html` (not in git). Open it in a browser.

- `ice.js`, `ice.css`: the buttons. The comment on top of `ice.js` lists the kinds and the style options.
- `tokens.css`: colours of both themes.
- `parts/`: one file per mockup: buttons, top buttons, task, new board and widget, widgets, adding a film or a book.

## Rules of the buttons

- One layer. The ice is whole and parts around what is under the pointer, what is chosen and the main action. Labels and icons never move.
- A button alone is never parted, also with an icon in it.
- Dark theme: ice stands out, light on its edges. Light theme: ice is pressed into the page, neutral grey, no blue.
- The ice comes from the edge the buttons stand at (`data-from`).
- Style is set once, in `Ice.style` (a setting of the user: round or square). A menu is always square. One button can differ: `data-shape` on it or on a parent.

The previews of boards above the capsule are already in the app and are not repeated here.
