# IS-Offline-Player

An offline journal for playing Ironsworn solo. You write what your character does; it suggests a move, you confirm, and it rolls and keeps the books.

**Play:** https://waltzing-chameleon.github.io/IS-Offline-Player/

Open that page in your phone's browser and choose Install app (or Add to Home screen) from the browser menu. After that it works without a connection.

Campaigns are stored only in the browser that made them. Nothing is uploaded. Use More > Back up this campaign regularly. The Play screen reminds you when a campaign has 30 new entries since its last backup, or a week has passed with at least 5.

## Working on it

The files at the top level are the built app. Edit `source/`, not those.

- `source/packs/ironsworn.json` holds every rule, table and asset. `source/docs/PACKS.md` explains how to write an expansion.
- `source/src/` is plain JavaScript with no dependencies. `theme.css` holds the whole look.

Rebuild and test (Node 22.2 or newer). The build also updates the files at the top level:

    cd source
    node tools/build.mjs
    node --test

The browser checks play the built app at phone and desktop sizes, including offline, updates, failed saves and damaged campaigns. They need Playwright once: `npm install --no-save playwright && npx playwright install chromium`. Then:

    npm run test:browser

## Credits and licence

This is an unofficial fan project. It is based on [Ironsworn](https://www.ironswornrpg.com) by Shawn Tomkin, licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The rules text has been shortened and rearranged for the app, and stays under that licence: non-commercial use only, keep the credit, and share changes under the same terms.

The map is adapted from the [Ironlands Hand-Drawn Map](https://notofthisworld.itch.io/ironlands-map) by NotofThisWorld, CC BY-NC-SA 4.0. It has been recolored and relabeled, and the result is under the same license.

Icons are from [game-icons.net](https://game-icons.net) (CC BY 3.0) and fonts are under the SIL Open Font License. Details are in `licenses.txt`.
