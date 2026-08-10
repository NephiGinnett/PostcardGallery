/* Postcard Gallery — data layer.
 *
 * Two sources of postcards:
 *   1. data/postcards.json  — the published collection, committed to the repo.
 *   2. localStorage         — cards uploaded from this browser, private to it.
 *
 * Classic script (no modules) so index.html also works when opened as a
 * plain file:// during local tinkering.
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'postcardgallery:v1';
  var COLLECTION_URL = 'data/postcards.json';

  /* Where committed postcard images live, and which repository to ask about
     them. On a *.github.io address both are read off the URL, so a fork needs
     no edit; this is the fallback for local work and custom domains. */
  var IMAGE_FOLDER = 'assets/postcards';
  var DEFAULT_REPO = { owner: 'NephiGinnett', repo: 'PostcardGallery' };

  /* Images are downscaled before they go anywhere near localStorage — a phone
     photo is several megabytes and the whole origin only gets about five. */
  var MAX_EDGE = 1600;
  var JPEG_QUALITY = 0.82;
  var PASSTHROUGH_BYTES = 250 * 1024;

  function uid() {
    return 'pc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function str(value, fallback) {
    return typeof value === 'string' ? value.trim() : (fallback || '');
  }

  function normalizeTags(tags) {
    var list = Array.isArray(tags) ? tags : String(tags || '').split(',');
    var seen = Object.create(null);
    var out = [];
    list.forEach(function (tag) {
      var clean = String(tag || '').trim().toLowerCase();
      if (!clean || seen[clean]) return;
      seen[clean] = true;
      out.push(clean);
    });
    return out;
  }

  function coord(value, limit) {
    var number = typeof value === 'number' ? value : parseFloat(value);
    if (isNaN(number) || number < -limit || number > limit) return null;
    return Math.round(number * 10000) / 10000;
  }

  /* Accepts both the hand-written JSON shape and our own exports. */
  function normalizePostcard(raw, origin) {
    if (!raw || typeof raw !== 'object') return null;

    var front = typeof raw.front === 'string' ? { src: raw.front } : (raw.front || {});
    var back = typeof raw.back === 'string' ? { src: raw.back } : (raw.back || {});
    if (!str(front.src)) return null;

    var lat = coord(raw.lat, 90);
    var lon = coord(raw.lon, 180);

    return {
      lat: lat !== null && lon !== null ? lat : null,
      lon: lat !== null && lon !== null ? lon : null,
      id: str(raw.id) || uid(),
      title: str(raw.title) || 'Untitled postcard',
      place: str(raw.place),
      date: str(raw.date),
      from: str(raw.from),
      to: str(raw.to),
      note: str(raw.note),
      tags: normalizeTags(raw.tags),
      front: { src: str(front.src), alt: str(front.alt) },
      back: str(back.src) ? { src: str(back.src), alt: str(back.alt) } : null,
      added: str(raw.added) || new Date().toISOString(),
      origin: origin || 'local'
    };
  }

  /* ── localStorage ──────────────────────────────────────────────────── */

  function readLocal() {
    var stored;
    try {
      stored = global.localStorage.getItem(STORAGE_KEY);
    } catch (err) {
      return []; // Private browsing, or storage disabled entirely.
    }
    if (!stored) return [];

    try {
      var parsed = JSON.parse(stored);
      var list = Array.isArray(parsed) ? parsed : parsed.postcards;
      if (!Array.isArray(list)) return [];
      return list.map(function (item) { return normalizePostcard(item, 'local'); })
                 .filter(Boolean);
    } catch (err) {
      console.warn('Saved postcards could not be read; leaving them untouched.', err);
      return [];
    }
  }

  function writeLocal(list) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, postcards: list }));
      return { ok: true };
    } catch (err) {
      var full = err && (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014);
      return {
        ok: false,
        message: full
          ? 'This browser is out of room for images. Export a backup, then remove a few cards.'
          : 'The postcard could not be saved to this browser.'
      };
    }
  }

  function storageBytes() {
    try {
      return (global.localStorage.getItem(STORAGE_KEY) || '').length;
    } catch (err) {
      return 0;
    }
  }

  /* ── Published collection ──────────────────────────────────────────── */

  function loadCollection() {
    if (!global.fetch) return Promise.resolve([]);

    return global.fetch(COLLECTION_URL, { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        var list = Array.isArray(data) ? data : (data && data.postcards);
        if (!Array.isArray(list)) return [];
        return list.map(function (item) { return normalizePostcard(item, 'collection'); })
                   .filter(Boolean);
      })
      .catch(function (err) {
        // Missing or unreadable is fine — the gallery just starts empty.
        console.info('No published collection loaded (' + err.message + ').');
        return [];
      });
  }

  /* ── Postcards discovered from the images folder ───────────────────── */

  var INDEX_URL = 'data/images.json';

  var FACE_SUFFIX = /[-_](front|back)$/i;
  var DATE_PREFIX = /^(\d{4}(?:-\d{2}(?:-\d{2})?)?)[-_]+(?=.)/;

  function titleFromSlug(slug) {
    var words = slug.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!words) return 'Untitled postcard';

    return words.split(' ').map(function (word) {
      return word.charAt(0).toUpperCase() + word.slice(1);
    }).join(' ');
  }

  /**
   * Turns a list of filenames into postcards.
   *
   *   1998-07-14-cannon-beach-front.jpg  ┐  one card, both faces, dated
   *   1998-07-14-cannon-beach-back.jpg   ┘
   *   paris.jpg                             one card, front only
   *
   * A leading date is lifted out of the name and the rest becomes the title.
   * Images already spoken for by data/postcards.json are skipped, so a
   * hand-written entry always beats the guess made from a filename.
   */
  function postcardsFromIndex(names, folder, stamp, taken) {
    var groups = [];
    var byKey = Object.create(null);

    names.forEach(function (name) {
      var stem = String(name).replace(/\.[^.]+$/, '');
      var faceMatch = FACE_SUFFIX.exec(stem);
      var face = faceMatch ? faceMatch[1].toLowerCase() : 'front';
      var key = faceMatch ? stem.slice(0, faceMatch.index) : stem;

      if (!byKey[key]) {
        byKey[key] = { key: key, front: null, back: null };
        groups.push(byKey[key]);
      }
      // An explicit -front wins over a bare filename for the same card.
      if (face === 'back') byKey[key].back = byKey[key].back || name;
      else if (!byKey[key].front || faceMatch) byKey[key].front = name;
    });

    return groups.map(function (group) {
      if (!group.front) return null;

      var src = folder + '/' + group.front;
      if (taken[src]) return null;

      var slug = group.key;
      var date = '';
      var dated = DATE_PREFIX.exec(slug);
      if (dated) {
        date = dated[1];
        slug = slug.slice(dated[0].length);
      }

      var title = titleFromSlug(slug);
      return normalizePostcard({
        id: 'folder:' + group.key,
        title: title,
        date: date,
        added: stamp,
        front: { src: src, alt: title },
        back: group.back ? { src: folder + '/' + group.back, alt: 'The back of ' + title } : null
      }, 'folder');
    }).filter(Boolean);
  }

  /**
   * @param {object[]} known  postcards already described by hand, whose images
   *                          should not be listed a second time
   */
  function loadFolderPostcards(known) {
    if (!global.fetch) return Promise.resolve([]);

    var taken = Object.create(null);
    (known || []).forEach(function (card) {
      if (card.front && card.front.src) taken[card.front.src] = true;
      if (card.back && card.back.src) taken[card.back.src] = true;
    });

    return global.fetch(INDEX_URL, { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || !Array.isArray(data.images)) return [];
        return postcardsFromIndex(
          data.images,
          str(data.folder) || IMAGE_FOLDER,
          str(data.generated) || new Date(0).toISOString(),
          taken
        );
      })
      .catch(function (err) {
        // No index yet, or unreadable. The curated collection still stands.
        console.info('No folder index loaded (' + err.message + ').');
        return [];
      });
  }

  /* ── Images already committed to the repository ────────────────────── */

  var repoImageCache = null;

  function repoTarget() {
    var pages = /^([^.]+)\.github\.io$/i.exec(global.location.hostname);
    if (!pages) return DEFAULT_REPO;

    var first = global.location.pathname.split('/').filter(Boolean)[0];
    return {
      owner: pages[1],
      // A user site lives at the root; a project site is under /<repo>/.
      repo: first && !/\.html?$/i.test(first) ? first : pages[1] + '.github.io'
    };
  }

  /**
   * Lists the images sitting in assets/postcards/ on the repository's default
   * branch, using GitHub's public API. No token: the repository is public, so
   * this is an anonymous read, and anonymous callers get 60 an hour — ample
   * for picking a picture now and then. The answer is cached for the session.
   */
  function listRepoImages() {
    if (repoImageCache) return Promise.resolve(repoImageCache);
    if (!global.fetch) return Promise.reject(new Error('This browser cannot list the folder.'));

    var target = repoTarget();
    var url = 'https://api.github.com/repos/' + target.owner + '/' + target.repo +
              '/contents/' + IMAGE_FOLDER;

    return global.fetch(url, { headers: { 'Accept': 'application/vnd.github+json' } })
      .then(function (res) {
        if (res.status === 404) {
          throw new Error('No ' + IMAGE_FOLDER + '/ folder in ' + target.owner + '/' +
                          target.repo + ' yet. Add your scans there and commit.');
        }
        if (res.status === 403) {
          throw new Error('GitHub is rate-limiting this address. Try again in a few minutes.');
        }
        if (!res.ok) throw new Error('GitHub answered ' + res.status + '.');
        return res.json();
      })
      .then(function (entries) {
        if (!Array.isArray(entries)) throw new Error('That path is not a folder.');

        var images = entries
          .filter(function (entry) {
            return entry && entry.type === 'file' &&
                   /\.(jpe?g|png|gif|webp|avif|svg)$/i.test(entry.name);
          })
          .map(function (entry) {
            return { name: entry.name, path: entry.path, size: entry.size || 0 };
          })
          .sort(function (a, b) { return a.name.localeCompare(b.name); });

        repoImageCache = images;
        return images;
      })
      .catch(function (err) {
        var message = err && err.message;
        throw new Error(!message || /Failed to fetch|NetworkError/i.test(message)
          ? 'Could not reach GitHub to list the folder.'
          : message);
      });
  }

  function forgetRepoImages() { repoImageCache = null; }

  /* ── Placing a postcard on the map ─────────────────────────────────── */

  /**
   * Look up a place name's coordinates using OpenStreetMap's public Nominatim
   * service. This is the one thing in the gallery that talks to an outside
   * server, it only ever happens when someone presses the button, and it only
   * sends the place text they typed. The answer is stored on the card, so the
   * map itself never needs the network.
   */
  function geocode(place) {
    var query = str(place);
    if (!query) return Promise.reject(new Error('Type a place first.'));
    if (!global.fetch) return Promise.reject(new Error('This browser cannot look places up.'));

    var url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' +
              encodeURIComponent(query);

    // Without this the button can spin forever behind a firewall.
    var options = { headers: { 'Accept': 'application/json' } };
    var timer = null;
    if (global.AbortController) {
      var controller = new global.AbortController();
      options.signal = controller.signal;
      timer = global.setTimeout(function () { controller.abort(); }, 12000);
    }

    return global.fetch(url, options)
      .then(function (res) {
        if (!res.ok) throw new Error('The lookup service answered ' + res.status + '.');
        return res.json();
      })
      .then(function (results) {
        if (!results || !results.length) throw new Error('No place found by that name.');

        var hit = results[0];
        var lat = coord(hit.lat, 90);
        var lon = coord(hit.lon, 180);
        if (lat === null || lon === null) throw new Error('That answer could not be read.');

        return { lat: lat, lon: lon, label: str(hit.display_name) || query };
      })
      .catch(function (err) {
        // Offline, blocked, timed out, rate-limited — all one thing to the
        // person waiting: it didn't work, here is what to do instead.
        var message = err && err.message;
        var opaque = !message || /Failed to fetch|aborted|NetworkError|signal/i.test(message) ||
                     (err && err.name === 'AbortError');
        throw new Error(opaque
          ? 'Could not reach the lookup service. You can type the coordinates instead.'
          : message);
      })
      .then(function (hit) { if (timer) global.clearTimeout(timer); return hit; },
            function (err) { if (timer) global.clearTimeout(timer); throw err; });
  }

  /* ── Image intake ──────────────────────────────────────────────────── */

  function readFileAsDataURL(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('That image could not be read.')); };
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('That file does not look like an image.')); };
      img.src = src;
    });
  }

  /**
   * Turn a picked File into a storable data URL, shrinking it when it is
   * bigger than the gallery will ever need. SVGs and already-small files pass
   * through untouched.
   */
  function prepareImage(file) {
    if (!file) return Promise.reject(new Error('No image chosen.'));
    if (!/^image\//.test(file.type)) return Promise.reject(new Error('Please choose an image file.'));

    return readFileAsDataURL(file).then(function (dataUrl) {
      if (file.type === 'image/svg+xml' || file.size <= PASSTHROUGH_BYTES) return dataUrl;

      return loadImage(dataUrl).then(function (img) {
        var scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
        var width = Math.max(1, Math.round(img.naturalWidth * scale));
        var height = Math.max(1, Math.round(img.naturalHeight * scale));

        var canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff'; // Flatten transparency; JPEG has no alpha.
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        var shrunk = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
        return shrunk.length < dataUrl.length ? shrunk : dataUrl;
      }).catch(function () {
        return dataUrl; // Cannot decode it here — keep the original bytes.
      });
    });
  }

  /* ── Public API ────────────────────────────────────────────────────── */

  var local = readLocal();

  var Store = {
    STORAGE_KEY: STORAGE_KEY,

    loadCollection: loadCollection,
    loadFolderPostcards: loadFolderPostcards,
    prepareImage: prepareImage,
    geocode: geocode,
    listRepoImages: listRepoImages,
    forgetRepoImages: forgetRepoImages,
    imageFolder: IMAGE_FOLDER,
    normalize: normalizePostcard,
    uid: uid,
    normalizeTags: normalizeTags,

    localPostcards: function () { return local.slice(); },

    add: function (postcard) {
      var record = normalizePostcard(postcard, 'local');
      if (!record) return { ok: false, message: 'A front image is required.' };

      var next = [record].concat(local);
      var result = writeLocal(next);
      if (!result.ok) return result;

      local = next;
      return { ok: true, postcard: record };
    },

    remove: function (id) {
      var next = local.filter(function (item) { return item.id !== id; });
      if (next.length === local.length) return { ok: false, message: 'That postcard is not stored here.' };

      var result = writeLocal(next);
      if (!result.ok) return result;

      local = next;
      return { ok: true };
    },

    /** Merge imported cards in, skipping ids that already exist. */
    importPostcards: function (raw) {
      var list = Array.isArray(raw) ? raw : (raw && raw.postcards);
      if (!Array.isArray(list)) return { ok: false, message: 'That file is not a postcard export.' };

      var known = Object.create(null);
      local.forEach(function (item) { known[item.id] = true; });

      var incoming = list
        .map(function (item) { return normalizePostcard(item, 'local'); })
        .filter(function (item) { return item && !known[item.id]; });

      if (!incoming.length) return { ok: true, added: 0 };

      var next = incoming.concat(local);
      var result = writeLocal(next);
      if (!result.ok) return result;

      local = next;
      return { ok: true, added: incoming.length };
    },

    exportPostcards: function () {
      return {
        version: 1,
        exported: new Date().toISOString(),
        postcards: local
      };
    },

    storageSummary: function () {
      var bytes = storageBytes();
      if (!local.length) return '';
      var mb = (bytes / (1024 * 1024)).toFixed(1);
      return local.length + (local.length === 1 ? ' postcard' : ' postcards') +
             ' saved in this browser · about ' + mb + ' MB used';
    }
  };

  global.PostcardStore = Store;
})(window);
