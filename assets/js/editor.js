/* Postcard Gallery — straighten & crop.
 *
 * Opens on one face of a postcard and hands back a new data URL. Built for
 * flatbed scans: quarter turns for a card fed in sideways, a fine angle for
 * one that sat askew, a crop box, and a one-press trim that finds the card
 * against a dark backing sheet.
 */
(function (global) {
  'use strict';

  var MIN_CROP = 24;          // px, in oriented-image space
  var TRIM_INSET = 2;         // px shaved off the detected edge, to be safe
  var ANALYSIS_EDGE = 320;    // downscale before looking for the card

  var el = {};
  var source = null;          // the Image being edited
  var oriented = null;        // canvas: source after rotation
  var scale = 1;              // oriented px -> displayed px
  var crop = null;            // {x, y, w, h} in oriented px
  var quarter = 0;            // 0-3 quarter turns
  var fine = 0;               // -15..15 degrees
  var finish = null;          // resolve fn for the open() promise

  var DIRS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

  function bind() {
    if (el.dialog) return;

    el.dialog = document.getElementById('editor');
    el.wrap = document.getElementById('editor-wrap');
    el.canvas = document.getElementById('editor-canvas');
    el.box = document.getElementById('editor-crop');
    el.angle = document.getElementById('editor-angle');
    el.angleOut = document.getElementById('editor-angle-value');
    el.note = document.getElementById('editor-note');

    DIRS.forEach(function (dir) {
      var handle = document.createElement('span');
      handle.className = 'crop__handle crop__handle--' + dir;
      handle.dataset.dir = dir;
      el.box.appendChild(handle);
    });

    el.dialog.addEventListener('click', function (event) {
      var action = event.target.closest('[data-editor]');
      if (action) actions[action.dataset.editor]();
    });

    el.angle.addEventListener('input', function () {
      fine = Number(el.angle.value);
      el.angleOut.textContent = (fine > 0 ? '+' : '') + fine + '°';
      reorient(true);
    });

    el.wrap.addEventListener('pointerdown', startDrag);
    global.addEventListener('resize', function () { if (source) layout(); });
  }

  /* ── Rotation ──────────────────────────────────────────────────────── */

  function reorient(keepCrop) {
    var radians = (quarter * 90 + fine) * Math.PI / 180;
    var sin = Math.abs(Math.sin(radians));
    var cos = Math.abs(Math.cos(radians));
    var w = source.naturalWidth;
    var h = source.naturalHeight;

    var canvas = document.createElement('canvas');
    canvas.width = Math.round(w * cos + h * sin);
    canvas.height = Math.round(w * sin + h * cos);

    var ctx = canvas.getContext('2d');
    /* The corners straightening swings into frame are left transparent, not
       filled: filling them white would hand the edge detector a bright border
       and hide the backing sheet it is looking for. They become white at the
       moment the crop is applied. */
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(radians);
    ctx.drawImage(source, -w / 2, -h / 2);

    oriented = canvas;

    if (!keepCrop || !crop) {
      crop = { x: 0, y: 0, w: canvas.width, h: canvas.height };
    } else {
      clampCrop();
    }
    layout();
  }

  function clampCrop() {
    crop.w = Math.max(MIN_CROP, Math.min(crop.w, oriented.width));
    crop.h = Math.max(MIN_CROP, Math.min(crop.h, oriented.height));
    crop.x = Math.max(0, Math.min(crop.x, oriented.width - crop.w));
    crop.y = Math.max(0, Math.min(crop.y, oriented.height - crop.h));
  }

  /* ── Layout ────────────────────────────────────────────────────────── */

  function layout() {
    var stage = el.wrap.parentNode.getBoundingClientRect();
    var maxW = Math.max(160, stage.width - 32);
    var maxH = Math.max(160, Math.min(global.innerHeight * 0.5, 460));

    scale = Math.min(maxW / oriented.width, maxH / oriented.height, 1);
    var w = Math.round(oriented.width * scale);
    var h = Math.round(oriented.height * scale);

    el.canvas.width = oriented.width;
    el.canvas.height = oriented.height;
    el.canvas.style.width = w + 'px';
    el.canvas.style.height = h + 'px';
    el.canvas.getContext('2d').drawImage(oriented, 0, 0);

    el.wrap.style.width = w + 'px';
    el.wrap.style.height = h + 'px';
    drawBox();
  }

  function drawBox() {
    el.box.style.left = Math.round(crop.x * scale) + 'px';
    el.box.style.top = Math.round(crop.y * scale) + 'px';
    el.box.style.width = Math.round(crop.w * scale) + 'px';
    el.box.style.height = Math.round(crop.h * scale) + 'px';
  }

  /* ── Dragging the crop box ─────────────────────────────────────────── */

  function startDrag(event) {
    var handle = event.target.closest('.crop__handle');
    var inside = event.target.closest('#editor-crop');
    if (!handle && !inside) return;

    event.preventDefault();
    el.wrap.setPointerCapture(event.pointerId);

    var dir = handle ? handle.dataset.dir : 'move';
    var startX = event.clientX;
    var startY = event.clientY;
    var start = { x: crop.x, y: crop.y, w: crop.w, h: crop.h };

    function move(moveEvent) {
      var dx = (moveEvent.clientX - startX) / scale;
      var dy = (moveEvent.clientY - startY) / scale;

      if (dir === 'move') {
        crop.x = start.x + dx;
        crop.y = start.y + dy;
        clampCrop();
        drawBox();
        return;
      }

      var left = start.x;
      var top = start.y;
      var right = start.x + start.w;
      var bottom = start.y + start.h;

      if (dir.indexOf('w') !== -1) left = Math.min(start.x + dx, right - MIN_CROP);
      if (dir.indexOf('e') !== -1) right = Math.max(start.x + start.w + dx, left + MIN_CROP);
      if (dir.indexOf('n') !== -1) top = Math.min(start.y + dy, bottom - MIN_CROP);
      if (dir.indexOf('s') !== -1) bottom = Math.max(start.y + start.h + dy, top + MIN_CROP);

      crop.x = Math.max(0, left);
      crop.y = Math.max(0, top);
      crop.w = Math.min(right, oriented.width) - crop.x;
      crop.h = Math.min(bottom, oriented.height) - crop.y;
      clampCrop();
      drawBox();
    }

    function end() {
      el.wrap.removeEventListener('pointermove', move);
      el.wrap.removeEventListener('pointerup', end);
      el.wrap.removeEventListener('pointercancel', end);
    }

    el.wrap.addEventListener('pointermove', move);
    el.wrap.addEventListener('pointerup', end);
    el.wrap.addEventListener('pointercancel', end);
  }

  /* ── Finding the card against its backing ──────────────────────────── */

  /**
   * Scans for the bright rectangle sitting on a dark backing sheet. Returns a
   * crop rect in oriented pixels, or null when nothing convincing turns up —
   * a scan on a white background, for instance, where there is no edge to find.
   */
  function detectCard() {
    var step = Math.max(1, Math.ceil(Math.max(oriented.width, oriented.height) / ANALYSIS_EDGE));
    var w = Math.max(8, Math.round(oriented.width / step));
    var h = Math.max(8, Math.round(oriented.height / step));

    var small = document.createElement('canvas');
    small.width = w;
    small.height = h;
    small.getContext('2d').drawImage(oriented, 0, 0, w, h);

    var pixels;
    try {
      pixels = small.getContext('2d').getImageData(0, 0, w, h).data;
    } catch (err) {
      return null; // Tainted canvas — a cross-origin image. Nothing we can do.
    }

    var lum = new Float32Array(w * h);
    var solid = new Uint8Array(w * h);   // 0 where straightening left a gap
    for (var i = 0; i < w * h; i++) {
      lum[i] = 0.299 * pixels[i * 4] + 0.587 * pixels[i * 4 + 1] + 0.114 * pixels[i * 4 + 2];
      solid[i] = pixels[i * 4 + 3] > 128 ? 1 : 0;
    }

    // The backing is whatever occupies the border of the scan.
    var edge = [];
    function sample(index) { if (solid[index]) edge.push(lum[index]); }
    for (var x = 0; x < w; x++) { sample(x); sample((h - 1) * w + x); }
    for (var y = 0; y < h; y++) { sample(y * w); sample(y * w + w - 1); }
    if (edge.length < 8) return null;

    edge.sort(function (a, b) { return a - b; });
    var background = edge[Math.floor(edge.length / 2)];

    var brightest = 0;
    for (var j = 0; j < lum.length; j++) {
      if (solid[j] && lum[j] > brightest) brightest = lum[j];
    }

    // Too little contrast between card and backing to call it.
    if (brightest - background < 40) return null;

    var threshold = background + (brightest - background) * 0.35;

    function span(count, total, need) {
      var first = -1;
      var last = -1;
      for (var k = 0; k < count.length; k++) {
        if (count[k] >= need) {
          if (first === -1) first = k;
          last = k;
        }
      }
      return first === -1 ? null : { first: first, last: last };
    }

    var rows = new Array(h).fill(0);
    var cols = new Array(w).fill(0);
    for (var yy = 0; yy < h; yy++) {
      for (var xx = 0; xx < w; xx++) {
        var at = yy * w + xx;
        if (solid[at] && lum[at] > threshold) { rows[yy]++; cols[xx]++; }
      }
    }

    var vertical = span(rows, h, w * 0.45);
    var horizontal = span(cols, w, h * 0.45);
    if (!vertical || !horizontal) return null;

    var rect = {
      x: horizontal.first * step + TRIM_INSET,
      y: vertical.first * step + TRIM_INSET,
      w: (horizontal.last - horizontal.first + 1) * step - TRIM_INSET * 2,
      h: (vertical.last - vertical.first + 1) * step - TRIM_INSET * 2
    };

    if (rect.w < MIN_CROP || rect.h < MIN_CROP) return null;
    // If it "found" essentially the whole scan there was no border to trim.
    if (rect.w > oriented.width * 0.985 && rect.h > oriented.height * 0.985) return null;

    return rect;
  }

  /* ── Actions ───────────────────────────────────────────────────────── */

  function say(message, isError) {
    el.note.textContent = message || '';
    el.note.hidden = !message;
    el.note.classList.toggle('is-error', Boolean(isError));
  }

  var actions = {
    left: function () { quarter = (quarter + 3) % 4; reorient(false); say(''); },
    right: function () { quarter = (quarter + 1) % 4; reorient(false); say(''); },

    trim: function () {
      var found = detectCard();
      if (!found) {
        say('No clear edge found. Drag the corners to crop by hand.', true);
        return;
      }
      crop = found;
      clampCrop();
      drawBox();
      say('Trimmed to the card. Nudge the corners if it took too much.');
    },

    reset: function () {
      quarter = 0;
      fine = 0;
      el.angle.value = '0';
      el.angleOut.textContent = '0°';
      reorient(false);
      say('');
    },

    cancel: function () { close(null); },

    apply: function () {
      var out = document.createElement('canvas');
      out.width = Math.max(1, Math.round(crop.w));
      out.height = Math.max(1, Math.round(crop.h));

      var ctx = out.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(oriented,
        Math.round(crop.x), Math.round(crop.y), out.width, out.height,
        0, 0, out.width, out.height);

      close(out.toDataURL('image/jpeg', 0.9));
    }
  };

  function close(result) {
    if (el.dialog.open) el.dialog.close();
    source = null;
    oriented = null;
    crop = null;
    var done = finish;
    finish = null;
    if (done) done(result);
  }

  /* ── Public ────────────────────────────────────────────────────────── */

  /**
   * @param {string} dataUrl  the image to work on
   * @param {string} label    which face this is, for the heading
   * @returns {Promise<string|null>}  a new data URL, or null if cancelled
   */
  function open(dataUrl, label) {
    bind();

    return new Promise(function (resolve) {
      var img = new Image();

      img.onload = function () {
        source = img;
        quarter = 0;
        fine = 0;
        crop = null;
        el.angle.value = '0';
        el.angleOut.textContent = '0°';
        say('');

        document.getElementById('editor-title').textContent =
          'Straighten & crop — ' + (label || 'image');

        finish = resolve;
        if (typeof el.dialog.showModal === 'function') el.dialog.showModal();
        else el.dialog.setAttribute('open', '');

        reorient(false);
        // The dialog animates in; measure once it has its final size.
        global.requestAnimationFrame(layout);
      };

      img.onerror = function () { resolve(null); };
      img.src = dataUrl;
    });
  }

  global.PostcardEditor = { open: open };
})(window);
