/* Postcard Gallery — interface.
 * Renders the wall, runs the composer, and drives the viewer.
 */
(function (global) {
  'use strict';

  var Store = global.PostcardStore;
  var LIGHTS_KEY = 'postcardgallery:lights';
  var ADMIN_KEY = 'postcardgallery:admin';

  /* Touch screens cannot hover, so they get an explicit flip button instead. */
  var canHover = !global.matchMedia || global.matchMedia('(hover: hover)').matches;

  var el = {
    gallery: document.getElementById('gallery'),
    empty: document.getElementById('empty'),
    status: document.getElementById('status'),
    search: document.getElementById('search'),
    sort: document.getElementById('sort'),
    tagbar: document.getElementById('tagbar'),
    senderbar: document.getElementById('senderbar'),
    mapView: document.getElementById('map-view'),
    mapSvg: document.getElementById('map-svg'),
    mapNote: document.getElementById('map-note'),
    locateBtn: document.getElementById('locate-btn'),
    locateStatus: document.getElementById('locate-status'),
    picker: document.getElementById('picker'),
    pickerGrid: document.getElementById('picker-grid'),
    pickerStatus: document.getElementById('picker-status'),
    pickerRefresh: document.getElementById('picker-refresh'),
    viewWall: document.getElementById('view-wall'),
    viewMap: document.getElementById('view-map'),
    addBtn: document.getElementById('add-btn'),
    exportBtn: document.getElementById('export-btn'),
    importBtn: document.getElementById('import-btn'),
    importFile: document.getElementById('import-file'),
    adminBtn: document.getElementById('admin-btn'),
    adminTools: document.getElementById('admin-tools'),
    adminStatus: document.getElementById('admin-status'),
    publishBtn: document.getElementById('publish-btn'),
    lightsBtn: document.getElementById('lights-btn'),
    storageMeter: document.getElementById('storage-meter'),

    composer: document.getElementById('composer'),
    composerForm: document.getElementById('composer-form'),
    composerError: document.getElementById('composer-error'),
    composerSave: document.getElementById('composer-save'),

    viewer: document.getElementById('viewer'),
    viewerImg: document.getElementById('viewer-img'),
    viewerTitle: document.getElementById('viewer-title'),
    viewerMeta: document.getElementById('viewer-meta'),
    viewerNote: document.getElementById('viewer-note'),
    viewerFlip: document.getElementById('viewer-flip'),
    viewerDelete: document.getElementById('viewer-delete')
  };

  var state = {
    collection: [],
    folder: [],
    query: '',
    tag: '',
    sender: '',
    admin: false,
    view: 'wall',
    sort: 'added-desc',
    visible: [],       // ids, in the order shown
    viewerIndex: -1,
    viewerFace: 'front',
    draft: { front: null, back: null }
  };

  /* ── Helpers ───────────────────────────────────────────────────────── */

  /* Three sources, in order of authority: entries written by hand in
     postcards.json, cards discovered from the images folder, and whatever
     this browser is holding. */
  function all() {
    return state.collection.concat(state.folder, Store.localPostcards());
  }

  function byId(id) {
    var list = all();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function formatDate(value) {
    if (!value) return '';
    var match = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(value);
    if (!match) return value;

    var year = match[1];
    if (!match[2]) return year;

    var date = new Date(Date.UTC(+year, +match[2] - 1, +(match[3] || 1)));
    if (isNaN(date.getTime())) return value;

    return date.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: match[3] ? 'numeric' : undefined,
      timeZone: 'UTC'
    });
  }

  function metaLine(card) {
    var bits = [];
    if (card.date) bits.push(formatDate(card.date));
    if (card.from) bits.push('From ' + card.from);
    if (card.to) bits.push('To ' + card.to);
    return bits.join(' · ');
  }

  function haystack(card) {
    return [card.title, card.place, card.from, card.to, card.note, card.tags.join(' '), card.date]
      .join(' ')
      .toLowerCase();
  }

  /* ── Filtering & sorting ───────────────────────────────────────────── */

  function currentList() {
    var query = state.query.trim().toLowerCase();
    var tag = state.tag;
    var sender = state.sender;

    var list = all().filter(function (card) {
      if (tag && card.tags.indexOf(tag) === -1) return false;
      if (sender && card.from !== sender) return false;
      if (query && haystack(card).indexOf(query) === -1) return false;
      return true;
    });

    var compare = {
      'added-desc': function (a, b) { return String(b.added).localeCompare(String(a.added)); },
      'date-desc': function (a, b) { return (b.date || '').localeCompare(a.date || ''); },
      'date-asc': function (a, b) {
        // Undated cards sink to the bottom rather than leading an "oldest" list.
        if (!a.date) return b.date ? 1 : 0;
        if (!b.date) return -1;
        return a.date.localeCompare(b.date);
      },
      'title-asc': function (a, b) { return a.title.localeCompare(b.title); },
      'place-asc': function (a, b) { return (a.place || '~').localeCompare(b.place || '~'); }
    }[state.sort];

    return compare ? list.slice().sort(compare) : list;
  }

  /* ── Rendering ─────────────────────────────────────────────────────── */

  function faceNode(card, face) {
    var wrap = document.createElement('div');
    wrap.className = 'card__face card__face--' + face;

    var image = card[face];
    if (image && image.src) {
      var img = document.createElement('img');
      img.src = image.src;
      img.alt = image.alt || (face === 'front'
        ? card.title
        : 'The back of ' + card.title);
      img.loading = 'lazy';
      img.decoding = 'async';
      wrap.appendChild(img);
    } else {
      wrap.classList.add('card__face--missing');
      var note = document.createElement('span');
      note.textContent = 'No back image for this card';
      wrap.appendChild(note);
    }
    return wrap;
  }

  function cardNode(card) {
    var article = document.createElement('article');
    article.className = 'card';
    article.dataset.id = card.id;
    article.dataset.face = 'front';

    /* The whole card is the affordance: brush past it and it turns over,
       click it and it goes up under the light. */
    var frame = document.createElement('div');
    frame.className = 'card__frame';
    frame.setAttribute('role', 'button');
    frame.tabIndex = 0;
    frame.setAttribute('aria-label', 'View ' + card.title + ' in detail');

    var flipper = document.createElement('div');
    flipper.className = 'card__flipper';
    flipper.appendChild(faceNode(card, 'front'));
    flipper.appendChild(faceNode(card, 'back'));
    frame.appendChild(flipper);
    article.appendChild(frame);

    if (canHover && card.back) {
      frame.addEventListener('mouseenter', function () { article.dataset.face = 'back'; });
      frame.addEventListener('mouseleave', function () { article.dataset.face = 'front'; });
    }

    var label = document.createElement('div');
    label.className = 'card__label';

    var title = document.createElement('h2');
    title.className = 'card__title';
    title.textContent = card.title;
    label.appendChild(title);

    if (card.place) {
      var place = document.createElement('p');
      place.className = 'card__place';
      place.textContent = card.place;
      label.appendChild(place);
    }

    var meta = metaLine(card);
    if (meta) {
      var metaEl = document.createElement('p');
      metaEl.className = 'card__meta';
      metaEl.textContent = meta;
      label.appendChild(metaEl);
    }

    if (card.tags.length) {
      var tagWrap = document.createElement('p');
      tagWrap.className = 'card__tags';
      card.tags.forEach(function (tag) {
        var chip = document.createElement('span');
        chip.className = 'card__tag';
        chip.textContent = tag;
        tagWrap.appendChild(chip);
      });
      label.appendChild(tagWrap);
    }

    /* Only one of these two is ever visible — the hint on machines with a
       pointer, the button on touch screens, where nothing can hover. */
    var hint = document.createElement('p');
    hint.className = 'card__hint';
    hint.textContent = card.back
      ? 'Hover to flip · click for detail'
      : 'Click for detail';
    label.appendChild(hint);

    if (card.back) {
      var flip = document.createElement('button');
      flip.type = 'button';
      flip.className = 'card__flip';
      flip.dataset.action = 'flip';
      flip.textContent = 'Turn it over';
      flip.setAttribute('aria-label', 'Turn over ' + card.title);
      label.appendChild(flip);
    }

    article.appendChild(label);
    return article;
  }

  /**
   * Draws one row of filter chips. `values` pulls the facet's values off a
   * card, so tags (many per card) and senders (one) share the same machinery.
   */
  function renderFacet(bar, key, allLabel, values) {
    var counts = Object.create(null);
    all().forEach(function (card) {
      values(card).forEach(function (value) {
        if (value) counts[value] = (counts[value] || 0) + 1;
      });
    });

    var names = Object.keys(counts).sort(function (a, b) {
      return counts[b] - counts[a] || a.localeCompare(b);
    });

    bar.textContent = '';
    if (!names.length) {
      bar.hidden = true;
      return;
    }

    names.unshift('');
    names.forEach(function (name) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.textContent = name ? name + ' (' + counts[name] + ')' : allLabel;
      chip.setAttribute('aria-pressed', String(state[key] === name));
      chip.addEventListener('click', function () {
        state[key] = state[key] === name ? '' : name;
        render();
      });
      bar.appendChild(chip);
    });
    bar.hidden = false;
  }

  function renderFacets() {
    renderFacet(el.tagbar, 'tag', 'All tags', function (card) { return card.tags; });
    renderFacet(el.senderbar, 'sender', 'Everyone', function (card) { return [card.from]; });
  }

  function render() {
    var list = currentList();
    state.visible = list.map(function (card) { return card.id; });

    el.gallery.textContent = '';
    var fragment = document.createDocumentFragment();
    list.forEach(function (card) { fragment.appendChild(cardNode(card)); });
    el.gallery.appendChild(fragment);

    var total = all().length;
    var filtering = Boolean(state.query.trim() || state.tag || state.sender);
    var onMap = state.view === 'map';

    el.empty.hidden = total > 0;
    document.getElementById('empty-line').textContent = state.admin
      ? 'Hang your first postcard — you can add the front and the back.'
      : 'Nothing has been hung here yet.';
    el.gallery.hidden = onMap || list.length === 0;
    el.mapView.hidden = !onMap || total === 0;

    if (!total) {
      el.status.textContent = '';
    } else if (!list.length) {
      el.status.textContent = 'No postcards match that search';
    } else if (filtering) {
      el.status.textContent = 'Showing ' + list.length + ' of ' + total;
    } else {
      el.status.textContent = total + (total === 1 ? ' postcard' : ' postcards') +
                              (onMap ? ' in the collection' : ' on the wall');
    }

    if (onMap) renderMap(list);

    renderFacets();
    el.storageMeter.textContent = Store.storageSummary();
  }

  /* ── Map ───────────────────────────────────────────────────────────── */

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function svgEl(name, attrs) {
    var node = document.createElementNS(SVG_NS, name);
    Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    return node;
  }

  function renderMap(list) {
    var atlas = global.WorldMap;
    if (!atlas) {
      el.mapNote.textContent = 'The map outline could not be loaded.';
      return;
    }

    el.mapSvg.setAttribute('viewBox', atlas.viewBox);

    // Keep the <title> child; rebuild everything after it.
    while (el.mapSvg.childNodes.length > 1) el.mapSvg.removeChild(el.mapSvg.lastChild);

    var land = svgEl('g', { class: 'map__land' });
    atlas.paths.forEach(function (d) {
      land.appendChild(svgEl('path', { d: d, 'fill-rule': 'evenodd' }));
    });
    el.mapSvg.appendChild(land);

    // Cards close enough together share one pin.
    var placed = list.filter(function (card) { return card.lat !== null && card.lon !== null; });
    var groups = Object.create(null);
    placed.forEach(function (card) {
      var key = card.lat.toFixed(1) + ',' + card.lon.toFixed(1);
      if (!groups[key]) groups[key] = { lat: card.lat, lon: card.lon, cards: [] };
      groups[key].cards.push(card);
    });

    var pins = svgEl('g', { class: 'map__pins' });
    Object.keys(groups).forEach(function (key) {
      var group = groups[key];
      var x = (group.lon + 180) / 360 * atlas.width;
      var y = (90 - group.lat) / 180 * atlas.height;
      var many = group.cards.length > 1;

      var pin = svgEl('g', {
        class: 'map__pin',
        transform: 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')',
        tabindex: '0',
        role: 'button'
      });

      var names = group.cards.map(function (card) {
        return card.title + (card.place ? ' — ' + card.place : '');
      });
      pin.setAttribute('aria-label', many
        ? group.cards.length + ' postcards from ' + (group.cards[0].place || 'here')
        : names[0]);

      // A fingertip is bigger than the dot; give it something to land on.
      pin.appendChild(svgEl('circle', { class: 'map__hit', r: 16 }));
      pin.appendChild(svgEl('circle', { class: 'map__halo', r: many ? 11 : 9 }));
      pin.appendChild(svgEl('circle', { class: 'map__dot', r: many ? 6 : 4.5 }));

      if (many) {
        var count = svgEl('text', { class: 'map__count', y: '2.2' });
        count.textContent = group.cards.length;
        pin.appendChild(count);
      }

      var tip = svgEl('title');
      tip.textContent = names.join('\n');
      pin.appendChild(tip);

      function reveal() {
        // Filter the wall down to this spot rather than opening one card —
        // a pin can stand for several.
        openViewer(group.cards[0].id, 'front');
      }
      pin.addEventListener('click', reveal);
      pin.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); reveal(); }
      });

      pins.appendChild(pin);
    });
    el.mapSvg.appendChild(pins);

    var unplaced = list.length - placed.length;
    if (!list.length) {
      el.mapNote.textContent = 'No postcards match that search.';
    } else if (!placed.length) {
      el.mapNote.textContent = 'None of these have a place yet. Open a postcard’s ' +
        'entry and use “Find on the map”, or add lat/lon to data/postcards.json.';
    } else {
      el.mapNote.textContent = placed.length + (placed.length === 1 ? ' postcard' : ' postcards') +
        ' pinned' + (unplaced ? ' · ' + unplaced + ' without a place yet' : '') +
        ' · click a pin to open it';
    }
  }

  function setView(view) {
    state.view = view === 'map' ? 'map' : 'wall';
    [el.viewWall, el.viewMap].forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.view === state.view));
    });
    render();
  }

  /* ── Gallery interactions ──────────────────────────────────────────── */

  function toggleFace(article) {
    article.dataset.face = article.dataset.face === 'front' ? 'back' : 'front';
    var button = article.querySelector('.card__flip');
    if (button) button.textContent = article.dataset.face === 'back' ? 'Turn it back' : 'Turn it over';
  }

  el.gallery.addEventListener('click', function (event) {
    var article = event.target.closest('.card');
    if (!article) return;

    if (event.target.closest('[data-action="flip"]')) {
      toggleFace(article);
      return;
    }
    // Clicking the card itself opens whichever face is currently showing.
    if (event.target.closest('.card__frame')) {
      openViewer(article.dataset.id, article.dataset.face);
    }
  });

  el.gallery.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;

    var frame = event.target.closest('.card__frame');
    if (!frame) return;

    event.preventDefault();
    openViewer(frame.parentNode.dataset.id, frame.parentNode.dataset.face);
  });

  /* ── Viewer ────────────────────────────────────────────────────────── */

  function showViewer() {
    var id = state.visible[state.viewerIndex];
    var card = byId(id);
    if (!card) return;

    var hasBack = Boolean(card.back && card.back.src);
    if (state.viewerFace === 'back' && !hasBack) state.viewerFace = 'front';

    var image = state.viewerFace === 'back' ? card.back : card.front;
    el.viewerImg.src = image.src;
    el.viewerImg.alt = image.alt || (state.viewerFace === 'back'
      ? 'The back of ' + card.title
      : card.title);

    el.viewerTitle.textContent = card.title;

    var meta = [card.place, metaLine(card)].filter(Boolean).join(' · ');
    el.viewerMeta.textContent = meta;
    el.viewerMeta.hidden = !meta;

    el.viewerNote.textContent = card.note;
    el.viewerNote.hidden = !card.note;

    el.viewerFlip.disabled = !hasBack;
    el.viewerFlip.textContent = !hasBack
      ? 'No back image'
      : state.viewerFace === 'front' ? 'Show the back' : 'Show the front';

    el.viewerDelete.hidden = card.origin !== 'local' || !state.admin;
    el.viewerDelete.dataset.id = card.id;
  }

  function openViewer(id, face) {
    var index = state.visible.indexOf(id);
    if (index === -1) return;

    state.viewerIndex = index;
    state.viewerFace = face === 'back' ? 'back' : 'front';
    showViewer();

    if (!el.viewer.open) {
      if (typeof el.viewer.showModal === 'function') el.viewer.showModal();
      else el.viewer.setAttribute('open', '');
    }
  }

  function stepViewer(delta) {
    if (!state.visible.length) return;
    state.viewerIndex = (state.viewerIndex + delta + state.visible.length) % state.visible.length;
    state.viewerFace = 'front';
    showViewer();
  }

  el.viewer.addEventListener('click', function (event) {
    var step = event.target.closest('[data-step]');
    if (step) {
      stepViewer(Number(step.dataset.step));
      return;
    }
    if (event.target.closest('[data-close]')) el.viewer.close();
  });

  el.viewerFlip.addEventListener('click', function () {
    state.viewerFace = state.viewerFace === 'front' ? 'back' : 'front';
    showViewer();
  });

  el.viewerDelete.addEventListener('click', function () {
    var id = el.viewerDelete.dataset.id;
    var card = byId(id);
    if (!card) return;
    if (!global.confirm('Take “' + card.title + '” off the wall? This cannot be undone.')) return;

    var result = Store.remove(id);
    if (!result.ok) {
      global.alert(result.message);
      return;
    }
    el.viewer.close();
    render();
  });

  document.addEventListener('keydown', function (event) {
    if (!el.viewer.open) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); stepViewer(1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); stepViewer(-1); }
  });

  /* ── Composer ──────────────────────────────────────────────────────── */

  /**
   * A face holds either a path to a file committed in the repo, or an image
   * carried in the browser as a data URL. The first costs nothing to publish;
   * the second gets embedded in postcards.json, so the difference is worth
   * showing on screen.
   */
  function setFace(face, src) {
    state.draft[face] = src || null;

    var zone = el.composer.querySelector('.dropzone[data-face="' + face + '"]');
    var preview = zone.querySelector('.dropzone__preview');
    var hint = zone.querySelector('.dropzone__hint');
    var source = zone.querySelector('.dropzone__source');
    var clear = zone.querySelector('[data-clear-face]');
    var edit = zone.querySelector('[data-edit-face]');
    var save = zone.querySelector('[data-save-face]');

    if (src) {
      var embedded = /^data:/.test(src);
      preview.src = src;
      preview.hidden = false;
      hint.hidden = true;
      clear.hidden = false;
      edit.hidden = false;
      save.hidden = !embedded;

      source.hidden = false;
      source.classList.toggle('is-embedded', embedded);
      source.textContent = embedded
        ? 'Held in this browser — publishing will embed it. Download it and commit it to ' +
          Store.imageFolder + '/ to keep it as a file.'
        : src;
    } else {
      preview.removeAttribute('src');
      preview.hidden = true;
      hint.hidden = false;
      clear.hidden = true;
      edit.hidden = true;
      save.hidden = true;
      source.hidden = true;
      source.textContent = '';
      zone.querySelector('input[type="file"]').value = '';
    }
  }

  function showComposerError(message) {
    el.composerError.textContent = message || '';
    el.composerError.hidden = !message;
  }

  function acceptFile(face, file) {
    if (!file) return;
    showComposerError('');
    el.composerSave.disabled = true;

    Store.prepareImage(file)
      .then(function (dataUrl) { setFace(face, dataUrl); })
      .catch(function (err) { showComposerError(err.message); })
      .then(function () { el.composerSave.disabled = false; });
  }

  el.composer.querySelectorAll('input[data-face-input]').forEach(function (input) {
    input.addEventListener('change', function () {
      acceptFile(input.dataset.faceInput, input.files && input.files[0]);
    });
  });

  el.composer.querySelectorAll('[data-clear-face]').forEach(function (button) {
    button.addEventListener('click', function () { setFace(button.dataset.clearFace, null); });
  });

  el.composer.querySelectorAll('[data-save-face]').forEach(function (button) {
    button.addEventListener('click', function () {
      var face = button.dataset.saveFace;
      var src = state.draft[face];
      if (!src || !/^data:/.test(src)) return;

      var title = (document.getElementById('f-title').value || 'postcard')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'postcard';

      var link = document.createElement('a');
      link.href = src;
      link.download = title + '-' + face + '.jpg';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    });
  });

  el.composer.querySelectorAll('[data-pick-face]').forEach(function (button) {
    button.addEventListener('click', function () { openPicker(button.dataset.pickFace); });
  });

  el.composer.querySelectorAll('[data-edit-face]').forEach(function (button) {
    button.addEventListener('click', function () {
      var face = button.dataset.editFace;
      if (!state.draft[face] || !global.PostcardEditor) return;

      global.PostcardEditor.open(state.draft[face], face === 'front' ? 'the front' : 'the back')
        .then(function (edited) { if (edited) setFace(face, edited); });
    });
  });

  el.composer.querySelectorAll('.dropzone').forEach(function (zone) {
    ['dragenter', 'dragover'].forEach(function (type) {
      zone.addEventListener(type, function (event) {
        event.preventDefault();
        zone.classList.add('is-dragging');
      });
    });
    ['dragleave', 'drop'].forEach(function (type) {
      zone.addEventListener(type, function () { zone.classList.remove('is-dragging'); });
    });
    zone.addEventListener('drop', function (event) {
      event.preventDefault();
      var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      acceptFile(zone.dataset.face, file);
    });
  });

  /* ── Choosing an image already committed to the repo ───────────────── */

  var pickerFace = 'front';

  function pickerSay(message) {
    el.pickerStatus.textContent = message || '';
    el.pickerStatus.hidden = !message;
  }

  function fillPicker() {
    el.pickerGrid.textContent = '';
    pickerSay('Looking in ' + Store.imageFolder + '/…');

    Store.listRepoImages()
      .then(function (images) {
        if (!images.length) {
          pickerSay('Nothing in ' + Store.imageFolder + '/ yet. Add your scans there on GitHub ' +
                    'and commit, then press Refresh.');
          return;
        }

        pickerSay(images.length + (images.length === 1 ? ' image' : ' images') + ' in the folder');

        images.forEach(function (image) {
          var choice = document.createElement('button');
          choice.type = 'button';
          choice.className = 'picker__item';
          choice.setAttribute('aria-label', 'Use ' + image.name);

          var thumb = document.createElement('img');
          thumb.src = image.path;
          thumb.alt = '';
          thumb.loading = 'lazy';

          var name = document.createElement('span');
          name.className = 'picker__name';
          name.textContent = image.name;

          choice.appendChild(thumb);
          choice.appendChild(name);
          choice.addEventListener('click', function () {
            setFace(pickerFace, image.path);
            el.picker.close();
          });

          el.pickerGrid.appendChild(choice);
        });
      })
      .catch(function (err) { pickerSay(err.message); });
  }

  function openPicker(face) {
    pickerFace = face;
    document.getElementById('picker-title').textContent =
      'Choose ' + (face === 'front' ? 'the front' : 'the back') + ' from the repo';

    if (typeof el.picker.showModal === 'function') el.picker.showModal();
    else el.picker.setAttribute('open', '');

    fillPicker();
  }

  el.picker.addEventListener('click', function (event) {
    if (event.target.closest('[data-picker-close]')) el.picker.close();
  });

  el.pickerRefresh.addEventListener('click', function () {
    Store.forgetRepoImages();
    fillPicker();
  });

  /* Place lookup — deliberately a button press, never automatic, because it
     is the only thing here that leaves the browser. */
  el.locateBtn.addEventListener('click', function () {
    var place = document.getElementById('f-place').value;

    el.locateBtn.disabled = true;
    el.locateStatus.textContent = 'Looking…';
    el.locateStatus.classList.remove('is-error');

    Store.geocode(place)
      .then(function (hit) {
        document.getElementById('f-lat').value = hit.lat;
        document.getElementById('f-lon').value = hit.lon;
        el.locateStatus.textContent = 'Found ' + hit.label.split(',').slice(0, 3).join(', ');
      })
      .catch(function (err) {
        el.locateStatus.textContent = err.message;
        el.locateStatus.classList.add('is-error');
      })
      .then(function () { el.locateBtn.disabled = false; });
  });

  function openComposer() {
    el.composerForm.reset();
    setFace('front', null);
    setFace('back', null);
    showComposerError('');
    el.locateStatus.textContent = '';
    el.locateStatus.classList.remove('is-error');
    if (typeof el.composer.showModal === 'function') el.composer.showModal();
    else el.composer.setAttribute('open', '');
    setTimeout(function () { document.getElementById('f-title').focus(); }, 60);
  }

  el.addBtn.addEventListener('click', openComposer);
  document.querySelectorAll('[data-add]').forEach(function (button) {
    button.addEventListener('click', openComposer);
  });

  el.composer.addEventListener('click', function (event) {
    if (event.target.closest('[data-close]')) el.composer.close();
  });

  el.composerForm.addEventListener('submit', function (event) {
    event.preventDefault();

    var data = new FormData(el.composerForm);
    var title = String(data.get('title') || '').trim();

    if (!state.draft.front) {
      showComposerError('A front image is required — choose a file, or pick one from the repo.');
      return;
    }
    if (!title) {
      showComposerError('Give the postcard a title.');
      return;
    }

    var result = Store.add({
      title: title,
      place: data.get('place'),
      date: data.get('date'),
      from: data.get('from'),
      to: data.get('to'),
      note: data.get('note'),
      tags: data.get('tags'),
      lat: data.get('lat'),
      lon: data.get('lon'),
      front: { src: state.draft.front, alt: title },
      back: state.draft.back ? { src: state.draft.back, alt: 'The back of ' + title } : null
    });

    if (!result.ok) {
      showComposerError(result.message);
      return;
    }

    el.composer.close();
    render();

    // Bring the new card into view so it is obvious where it landed.
    var fresh = el.gallery.querySelector('[data-id="' + result.postcard.id + '"]');
    if (fresh && fresh.scrollIntoView) fresh.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  /* ── Export / import ───────────────────────────────────────────────── */

  el.exportBtn.addEventListener('click', function () {
    var payload = Store.exportPostcards();
    if (!payload.postcards.length) {
      global.alert('There are no browser-stored postcards to export yet.');
      return;
    }

    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'postcards-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });

  el.importBtn.addEventListener('click', function () { el.importFile.click(); });

  el.importFile.addEventListener('change', function () {
    var file = el.importFile.files && el.importFile.files[0];
    if (!file) return;

    var reader = new FileReader();
    reader.onload = function () {
      var result;
      try {
        result = Store.importPostcards(JSON.parse(reader.result));
      } catch (err) {
        global.alert('That file could not be read as JSON.');
        return;
      }
      if (!result.ok) {
        global.alert(result.message);
        return;
      }
      render();
      global.alert(result.added
        ? 'Added ' + result.added + (result.added === 1 ? ' postcard.' : ' postcards.')
        : 'Everything in that file is already on the wall.');
    };
    reader.readAsText(file);
    el.importFile.value = '';
  });

  /* ── Curator's tools ───────────────────────────────────────────────── */

  /**
   * Admin mode only decides which controls are on screen. It is not a lock,
   * and it does not need to be: this is a static site, so nothing a visitor
   * does in their own browser can reach the published collection. Hiding the
   * tools keeps the gallery looking like a gallery rather than a submission
   * form.
   */
  function applyAdmin(on) {
    state.admin = Boolean(on);

    el.adminBtn.setAttribute('aria-pressed', String(state.admin));
    el.adminTools.hidden = !state.admin;
    el.addBtn.hidden = !state.admin;
    el.adminStatus.textContent = '';

    document.querySelectorAll('[data-add]').forEach(function (button) {
      button.hidden = !state.admin;
    });

    try { global.localStorage.setItem(ADMIN_KEY, state.admin ? 'on' : 'off'); } catch (err) { /* fine */ }

    if (el.viewer.open) showViewer();
    render();
  }

  el.adminBtn.addEventListener('click', function () { applyAdmin(!state.admin); });

  function adminSay(message) {
    el.adminStatus.textContent = message || '';
  }

  /* The entries, ready to paste into data/postcards.json — the way a card
     stops living in one browser and becomes part of the published site. */
  el.publishBtn.addEventListener('click', function () {
    var cards = Store.localPostcards();
    if (!cards.length) {
      adminSay('Nothing added in this browser yet.');
      return;
    }

    var entries = cards.map(function (card) {
      var entry = {
        id: card.id,
        title: card.title,
        place: card.place,
        date: card.date,
        from: card.from,
        to: card.to,
        note: card.note,
        tags: card.tags,
        added: card.added,
        front: card.front
      };
      if (card.lat !== null && card.lon !== null) {
        entry.lat = card.lat;
        entry.lon = card.lon;
      }
      if (card.back) entry.back = card.back;
      return entry;
    });

    var text = JSON.stringify(entries, null, 2).replace(/^\[\n|\n\]$/g, '').replace(/^ {2}/gm, '    ');

    function done() {
      adminSay(cards.length + (cards.length === 1 ? ' entry' : ' entries') +
               ' copied — paste into the "postcards" list in data/postcards.json, then commit.');
    }

    if (global.navigator.clipboard && global.navigator.clipboard.writeText) {
      global.navigator.clipboard.writeText(text).then(done, function () {
        adminSay('Could not reach the clipboard. Use "Back up to a file" instead.');
      });
    } else {
      adminSay('Could not reach the clipboard. Use "Back up to a file" instead.');
    }
  });

  /* ── Gallery lights ────────────────────────────────────────────────── */

  function applyLights(mode) {
    var dim = mode === 'dim';
    document.documentElement.dataset.lights = dim ? 'dim' : 'bright';
    el.lightsBtn.setAttribute('aria-pressed', String(dim));
    el.lightsBtn.textContent = dim ? 'Lights on' : 'Lights';
    try { global.localStorage.setItem(LIGHTS_KEY, dim ? 'dim' : 'bright'); } catch (err) { /* fine */ }
  }

  el.lightsBtn.addEventListener('click', function () {
    applyLights(document.documentElement.dataset.lights === 'dim' ? 'bright' : 'dim');
  });

  /* ── Controls ──────────────────────────────────────────────────────── */

  var searchTimer;
  el.search.addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      state.query = el.search.value;
      render();
    }, 120);
  });

  el.sort.addEventListener('change', function () {
    state.sort = el.sort.value;
    render();
  });

  [el.viewWall, el.viewMap].forEach(function (button) {
    button.addEventListener('click', function () { setView(button.dataset.view); });
  });

  /* ── Boot ──────────────────────────────────────────────────────────── */

  var saved = 'bright';
  var admin = 'off';
  try {
    saved = global.localStorage.getItem(LIGHTS_KEY) || 'bright';
    admin = global.localStorage.getItem(ADMIN_KEY) || 'off';
  } catch (err) { /* fine */ }

  // ?admin gets the tools back if the flag was ever lost.
  if (/[?&#]admin\b/.test(global.location.search + global.location.hash)) admin = 'on';

  applyLights(saved);
  applyAdmin(admin === 'on');

  Store.loadCollection()
    .then(function (cards) {
      state.collection = cards;
      render();
      // The folder index is read second so hand-written entries can claim
      // their images before anything is inferred from a filename.
      return Store.loadFolderPostcards(cards);
    })
    .then(function (cards) {
      state.folder = cards;
      render();
    });
})(window);
