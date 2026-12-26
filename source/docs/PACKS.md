# Rule packs

A pack is one JSON file. Add it in the app under More > Rule packs. `test/sample-pack.json` is a small working expansion with its own track type, moves and combined oracle; copy it as a starting point.

    { "format": 1, "id": "my-pack", "name": "My pack", "version": "1.0.0", "requires": ["ironsworn"], "credit": "...",
      "moves": [], "assets": [], "oracles": [], "foes": [], "truths": [], "regions": [],
      "trackTypes": [], "debilities": [], "stats": [], "rules": [], "glossary": [], "patches": {} }

Every list is optional. Each entry needs an `id` and a `name`. An entry with the id of an existing one replaces it. `patches` changes fields of another pack's entries: `{"moves": {"make-camp": {"text": "..."}}}`.

Moves, assets, foes, truths, stats and track types can set `"icon"` to any icon name listed under `paths` in `src/art/icons.json`, for example `"icon": "spider-face"`. Without one, the app picks a general icon.

## Moves

| Field | Meaning |
|---|---|
| `kind` | `action` (d6 + stat), `progress` (track score), `none` (applies `ops` at once), `info` (text only) |
| `category`, `text` | Where it is listed; the rules text |
| `rolls` | `[{"stat": "wits", "t": "With insight"}]`. Stats can also be `health`, `max:health,iron`, `min:wits,iron` |
| `cues` | Two lists of words: strong phrases, then weak hints. These drive the suggestions |
| `track`, `create` | Track type used; `true` lets the move start one, `"always"` starts one by default |
| `adds` | `[{"t": "You share a bond", "n": 1}]` |
| `outcomes` | `strong`, `weak`, `miss`, each with `text` and `ops` |

## Ops

| Op | Effect |
|---|---|
| `{"m": "supply", "n": -1}` | Change health, spirit, supply or momentum |
| `{"prog": 1}` / `{"ticks": 1}` | Mark progress by rank / mark ticks |
| `{"go": "pay-the-price"}` | Queue another move. `n` sets an amount, `optional` marks it optional |
| `{"table": "oracle-id"}` | Queue a table roll. `{"byStat": {"wits": "a", "default": "b"}}` picks by the stat rolled |
| `{"choose": 1, "options": [{"t": "Text", "ops": []}]}` | Let the player choose |
| `{"next": 1, "label": "..."}` | Bonus on a later roll |
| `{"init": "you"}` | Set initiative (`you` or `foe`) |
| `{"close": "status"}` / `{"recommit": 1}` | Finish the track / clear progress and raise its rank |
| `{"xp": ...}`, `{"mark": ...}`, `{"clear": ...}` | Experience, mark a debility, clear one. See `packs/ironsworn.json` for use |

`packs/ironsworn.json` uses every op, so search it for examples.

## Oracles

`rows` is `[[from, to, "Result"], ...]` and must cover 1 to 100 with no gaps. A fourth item is a nested table. `parts` holds two or more tables rolled together.

`compose` builds a table from the track in play, which is how Delve combines a site's theme and domain:

    "compose": [{"field": "theme", "set": "features"}, {"field": "domain", "set": "features"}, {"rows": [[...]]}]

The matching track type lists `fields`, each with `options`, each with `tables` keyed by `set`.

## Track types

`{"id", "name", "plural", "advance": "move-id", "finish": "move-id", "fields": [...]}`

## Assets

`{"id", "name", "type", "intro", "fields": [], "meter": {"name", "max"}, "abilities": [{"name", "text", "on": true, "mods": []}]}`

`mods` offers a bonus on a move: `{"moves": ["strike"], "add": 1, "reroll": true, "stats": ["edge"]}`. The player ticks it when it applies.

Set `"earned": true` on an asset that has to be earned in play. The random picker in character creation skips it.

## Quick reference and glossary

`rules` entries fill the quick reference and `glossary` entries the glossary. Both are `{"id", "name", "text", "see": ["move-id"]}`. A rules entry can also have `"table": [["Heading", "Heading"], ["cell", "cell"]]`. Lines starting with `•` become bullets.

## Map

A region can have `"area"`, a list of `[x, y]` corners on the 1545 by 2000 map, and `"label": [x, y, degrees]` for its name. Areas may overlap; the smallest one that holds a point wins.
