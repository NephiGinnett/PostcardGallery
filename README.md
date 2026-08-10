# Postcard Gallery

A collection of my precious postcards and memories — part of a collection meant to retain the
important moments in my life.

It's a small static site: a bright, daylit gallery wall where every card hangs with **both faces**,
the picture on the front and the message on the back. No build step, no dependencies, no server.

**Live site:** https://nephiginnett.github.io/PostcardGallery/

---

## Turning on GitHub Pages

Open this page and pick the two settings below:

**https://github.com/NephiGinnett/PostcardGallery/settings/pages**

| Setting | Choose |
| --- | --- |
| **Source** | Deploy from a branch |
| **Branch** | `main` &nbsp;/&nbsp; `/ (root)` — then **Save** |

The first build takes a minute or two. After that the gallery is at
**https://nephiginnett.github.io/PostcardGallery/**, and every push to `main` republishes it.

> The branch dropdown only lists branches that exist on GitHub. If the work is still on a feature
> branch, merge it into `main` first — or point Pages at that branch instead.

## Adding postcards

The intended way round is: **commit your scans first, then catalogue them on the site.**

1. On GitHub, open [`assets/postcards/`][folder], press **Add file → Upload files**, drag your
   scans in, and commit. (Or `git add` them locally and push.)
2. On the site, press **Admin**, then **Add a postcard**.
3. For each face press **From the repo** and pick the scan from the thumbnail grid.
4. Fill in the title, place, date, sender and message, and save.
5. Press **Copy for publishing**, paste into `data/postcards.json`, commit.

Done this way the postcard *points at* the committed file, so its entry is a few hundred bytes of
plain JSON that stays readable in a diff. You can also choose a file straight from your computer —
handy for cropping something before you commit it — but that image is then carried inside the
browser and gets embedded in `postcards.json` when published, which bloats the file. The composer
says which of the two you have, and offers **Download** so you can save a cropped image, commit it,
and point at it instead.

[folder]: https://github.com/NephiGinnett/PostcardGallery/tree/main/assets/postcards

The folder listing comes from GitHub's public API, read anonymously — no token, and no setup on a
fork, since the owner and repo are read off the `github.io` address. Anonymous callers get 60
requests an hour, which is plenty for picking pictures; the list is cached until you press
**Refresh**. Newly committed files appear once Pages has finished rebuilding, usually a minute.

There are two places a postcard can live, and they do different things.

### In your browser (private to you)

Press **Admin** in the top-right corner first — the authoring tools are hidden by default, so
visitors see a gallery rather than a submission form. The setting is remembered; `?admin` in the
URL brings it back if you ever lose it.

Then click **Add a postcard**, and choose a **front** image and a **back** image, fill in the title,
place, date, who it's from, and the message. Cards added this way are saved in *your browser's*
storage — nobody else sees them, and they don't leave your machine. Large photos are automatically
scaled down to fit.

**Straighten & crop** opens each image in an editor built for flatbed scans:

- **Left / Right** for a card that went through the scanner sideways.
- **Straighten**, ±15° in half-degree steps, for one that sat askew on the glass.
- **Trim the backing** finds the card against a dark backing sheet and snaps the crop to its edges
  in one press. If there isn't enough contrast to be sure, it says so and leaves the crop alone.
- Drag the corners or edges for anything else. Rule-of-thirds guides help line the card up.

Rotating resets the crop, since the frame has changed shape. Nothing is written until you press
**Use this crop**, and the original file on disk is never touched.

**Cards are saved the instant you add them.** You never have to press anything to keep them — they
are written to this browser's storage immediately and are still there after a reload or a restart.
The three buttons under **Admin** are for the things that storage cannot do on its own:

| Button | What it's for |
| --- | --- |
| **Copy for publishing** | Copies your cards as `postcards.json` entries. Paste them into the `postcards` list in `data/postcards.json`, commit, and they're live for everyone — the only way a card leaves your machine. |
| **Back up to a file** | Writes a JSON file to your downloads. Insurance against clearing site data, which would otherwise take the collection with it. |
| **Restore from a file** | Reads that file back. Use it on a new laptop, in a different browser, or after a wipe. |

Nothing needs to be exported and re-imported in the ordinary course of things. Back up when you'd
be sad to lose the work; publish when you want the world to see it.

### Can visitors add postcards?

No. This is a static site with no server, so a visitor pressing **Add a postcard** would only ever
write to *their own* browser — it cannot reach your published collection or anyone else's view of
it. Hiding the tools behind **Admin** is about keeping the gallery looking like a gallery; it is
not a lock, and does not need to be. The only way a card becomes public is you committing it to
`data/postcards.json`.

### Committed to the repo (visible to everyone)

1. Put the image files in `assets/postcards/`.
2. Add an entry to `data/postcards.json`:

```json
{
  "id": "paris-1997",
  "title": "A rainy week in Paris",
  "place": "Paris, France",
  "lat": 48.8566,
  "lon": 2.3522,
  "date": "1997-04-11",
  "from": "Aunt Marie",
  "to": "Me",
  "note": "What the card says, or what you remember about it.",
  "tags": ["family", "1990s"],
  "front": { "src": "assets/postcards/paris-1997-front.jpg", "alt": "The Seine at dusk" },
  "back":  { "src": "assets/postcards/paris-1997-back.jpg",  "alt": "Handwritten note and stamp" }
}
```

3. Commit and push. Pages redeploys on its own.

Only `title` and `front` are required. `back` can be left out entirely — the card still hangs, and
flipping it shows a polite "no back image" panel. `date` accepts `1997`, `1997-04`, or `1997-04-11`.
`lat` / `lon` put the card on the map; leave them out and it simply isn't pinned.

The three `sample-*` entries in `data/postcards.json` are demonstrations; delete them (and
`assets/samples/`) once you've added cards of your own.

## The map

The **Map** tab pins every postcard by where it was sent from, and obeys whatever search, tag, or
sender filter is active. Pins within about ten kilometres of each other merge into one, labelled
with the count. Click a pin to open that postcard.

The world outline is baked into `assets/js/worldmap.js` — simplified [Natural Earth][ne] 1:110m
land polygons, public domain, about 18 KB. No tile server, no map library, nothing fetched at
runtime. It is deliberately coarse; this is a pin map, not an atlas. Regenerate it with
`tools/genmap.py` if you ever want it finer or coarser.

To place a card, either type coordinates directly, or press **Find on the map** in the composer.
That sends the place text you typed to [OpenStreetMap's Nominatim][nominatim] and stores the
coordinates that come back. It only ever runs when you press it, and once a card has coordinates
the map never needs the network again. If the lookup is unreachable or blocked, it says so and you
can type the numbers in.

Along with listing `assets/postcards/`, this is one of only two requests the site ever makes to an
outside server. Both happen behind the **Admin** toggle, only on a button press, and only ever send
what you typed. A visitor just looking at the gallery causes neither.

[ne]: https://www.naturalearthdata.com/
[nominatim]: https://nominatim.org/


## What's in here

```
index.html              the gallery
404.html                a matching not-found page
.nojekyll               tells Pages to serve the files as-is
data/postcards.json     the published collection
assets/css/style.css    the museum: warm plaster walls, white mats, brass labels
assets/js/store.js      loading, saving, image downscaling, import/export, place lookup
assets/js/editor.js     straighten, crop, and find the card against its backing
assets/js/worldmap.js   generated world outline for the map tab
assets/js/app.js        rendering, filtering, the map, the composer and the viewer
assets/postcards/       your own postcard images
assets/samples/         the three demo cards
tools/genmap.py         regenerates worldmap.js from Natural Earth data
```

## Running it locally

Any static server works, because `data/postcards.json` is fetched over HTTP:

```sh
python3 -m http.server 8000   # then open http://localhost:8000
```

Opening `index.html` straight from disk mostly works too — the browser blocks the JSON fetch, so
the published collection is skipped, but anything you add yourself still shows up.

## Details worth knowing

- **Hover** a card and it turns over on the wall; move away and it turns back. **Click** it — anywhere —
  to bring it up large, showing whichever face you were looking at, with arrow keys moving between cards.
  On touch screens, where nothing can hover, each card gets a *Turn it over* button instead.
- Search covers titles, places, names, tags, and message text. Two rows of chips filter the wall —
  one for tags, one for who sent the card — and they combine with each other and with the search
  box. Sorting handles postmark dates and undated cards.
- **Lights** dims the gallery to a warm evening mode, remembered between visits.
- Reduced-motion preferences are respected, the whole thing is keyboard navigable, and it prints
  cleanly if you ever want a paper catalogue.
