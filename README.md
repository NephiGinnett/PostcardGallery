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

There are two ways, and they do different things.

### 1. From the site itself (private to you)

Click **Add a postcard**, then choose a **front** image and a **back** image, fill in the title,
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

Use **Export** to download those cards as a JSON backup, and **Import** to restore them (on a new
laptop, in another browser, or after clearing site data).

### 2. Committed to the repo (visible to everyone)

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
That button is the one thing in this whole site that talks to an outside server: it sends the place
text you typed to [OpenStreetMap's Nominatim][nominatim] and stores the coordinates that come back.
It only ever runs when you press it, and once a card has coordinates the map never needs the
network again. If the lookup is unreachable or blocked, it says so and you can type the numbers in.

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
