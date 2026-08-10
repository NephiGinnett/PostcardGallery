/* Postcard Gallery — interface.
 * Renders the wall, runs the composer, and drives the viewer.
 */
(function (global) {
  'use strict';

  var Store = global.PostcardStore;
  var LIGHTS_KEY = 'postcardgallery:lights';

  /* Touch screens cannot hover, so they get an explicit flip button instead. */
  var canHover = !global.matchMedia || global.matchMedia('(hover: hover)').matches;

  var el = {
    gallery: document.getElementById('gallery'),
    empty: document.getElementById('empty'),
    status: document.getElementById('status'),
    search: document.getElementById('search'),
    sort: document.getElementById('sort'),
    tagbar: document.getElementById('tagbar'),
    addBtn: document.getElementById('add-btn'),
    exportBtn: document.getElementById('export-btn'),
    importBtn: document.getElementById('import-btn'),
    importFile: document.getElementById('import-file'),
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
    query: '',
    tag: '',
    sort: 'added-desc',
    visible: [],       // ids, in the order shown
    viewerIndex: -1,
    viewerFace: 'front',
    draft: { front: null, back: null }
  };

  /* ── Helpers ───────────────────────────────────────────────────────── */

  function all() {
    return state.collection.concat(Store.localPostcards());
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

    var list = all().filter(function (card) {
      if (tag && card.tags.indexOf(tag) === -1) return false;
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

  function renderTags() {
    var counts = Object.create(null);
    all().forEach(function (card) {
      card.tags.forEach(function (tag) { counts[tag] = (counts[tag] || 0) + 1; });
    });

    var tags = Object.keys(counts).sort(function (a, b) {
      return counts[b] - counts[a] || a.localeCompare(b);
    });

    el.tagbar.textContent = '';
    if (!tags.length) {
      el.tagbar.hidden = true;
      return;
    }

    tags.unshift('');
    tags.forEach(function (tag) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.textContent = tag ? tag + ' (' + counts[tag] + ')' : 'Everything';
      chip.setAttribute('aria-pressed', String(state.tag === tag));
      chip.addEventListener('click', function () {
        state.tag = state.tag === tag ? '' : tag;
        render();
      });
      el.tagbar.appendChild(chip);
    });
    el.tagbar.hidden = false;
  }

  function render() {
    var list = currentList();
    state.visible = list.map(function (card) { return card.id; });

    el.gallery.textContent = '';
    var fragment = document.createDocumentFragment();
    list.forEach(function (card) { fragment.appendChild(cardNode(card)); });
    el.gallery.appendChild(fragment);

    var total = all().length;
    var filtering = Boolean(state.query.trim() || state.tag);

    el.empty.hidden = total > 0;
    el.gallery.hidden = list.length === 0;

    if (!total) {
      el.status.textContent = '';
    } else if (!list.length) {
      el.status.textContent = 'No postcards match that search';
    } else if (filtering) {
      el.status.textContent = 'Showing ' + list.length + ' of ' + total;
    } else {
      el.status.textContent = total + (total === 1 ? ' postcard' : ' postcards') + ' on the wall';
    }

    renderTags();
    el.storageMeter.textContent = Store.storageSummary();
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

    el.viewerDelete.hidden = card.origin !== 'local';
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

  function setFace(face, dataUrl) {
    state.draft[face] = dataUrl;

    var zone = el.composer.querySelector('.dropzone[data-face="' + face + '"]');
    var preview = zone.querySelector('.dropzone__preview');
    var hint = zone.querySelector('.dropzone__hint');
    var clear = zone.querySelector('[data-clear-face]');

    if (dataUrl) {
      preview.src = dataUrl;
      preview.hidden = false;
      hint.hidden = true;
      clear.hidden = false;
    } else {
      preview.removeAttribute('src');
      preview.hidden = true;
      hint.hidden = false;
      clear.hidden = true;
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

  function openComposer() {
    el.composerForm.reset();
    setFace('front', null);
    setFace('back', null);
    showComposerError('');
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
      showComposerError('A front image is required — that is the picture side.');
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

  /* ── Boot ──────────────────────────────────────────────────────────── */

  var saved = 'bright';
  try { saved = global.localStorage.getItem(LIGHTS_KEY) || 'bright'; } catch (err) { /* fine */ }
  applyLights(saved);

  render();

  Store.loadCollection().then(function (cards) {
    state.collection = cards;
    render();
  });
})(window);
