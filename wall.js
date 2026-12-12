(function (root) {
  'use strict';

  function createWishWall(canvas) {
    if (!canvas) return null;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;

    var currentTiles = [100, 0, 0];
    var sorted = false;
    var items = [];
    var animStart = 0;
    var rafId = null;

    var spriteCacheDpr = 0;
    var sprites = null;

    function buildItems(counts) {
      var list = [];
      for (var i = 0; i < counts[0]; i++) list.push('S');
      for (var j = 0; j < counts[1]; j++) list.push('A');
      for (var k = 0; k < counts[2]; k++) list.push('B');
      while (list.length < 100) list.push('B');
      if (list.length > 100) list.length = 100;

      if (!sorted) {
        var seed = counts[0] * 131 + counts[1] * 17 + 42;
        function rand() {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          return seed / 4294967296;
        }
        for (var m = list.length - 1; m > 0; m--) {
          var idx = Math.floor(rand() * (m + 1));
          var tmp = list[m];
          list[m] = list[idx];
          list[idx] = tmp;
        }
      }
      return list;
    }

    function drawStar(sctx, x, y, r, color) {
      sctx.save();
      sctx.translate(x, y);
      sctx.fillStyle = color;
      sctx.beginPath();
      for (var i = 0; i < 8; i++) {
        var rad = i % 2 === 0 ? r : r * 0.34;
        var ang = (i * Math.PI) / 4 - Math.PI / 2;
        var px = Math.cos(ang) * rad;
        var py = Math.sin(ang) * rad;
        if (i === 0) sctx.moveTo(px, py);
        else sctx.lineTo(px, py);
      }
      sctx.closePath();
      sctx.fill();
      sctx.restore();
    }

    function makeSprite(tier, cell, dpr) {
      var off = document.createElement('canvas');
      off.width = Math.ceil(cell * dpr);
      off.height = Math.ceil(cell * dpr);
      var sctx = off.getContext('2d');
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Build one luminous gem per tier, then reuse it for all 100 cells.
      var colors = {
        S: ['#ffdb8a', '#fffbe1'],
        A: ['#c199ff', '#f3deff'],
        B: ['#73b9ff', '#d5efff']
      }[tier];
      var mid = cell / 2;
      var radius = tier === 'S' ? 12 : tier === 'A' ? 10 : 8;
      var glow = sctx.createRadialGradient(mid, mid, 0, mid, mid, mid);
      glow.addColorStop(0, colors[0] + 'aa');
      glow.addColorStop(1, colors[0] + '00');
      sctx.fillStyle = glow;
      sctx.fillRect(0, 0, cell, cell);
      sctx.strokeStyle = colors[0] + '88';
      sctx.lineWidth = 0.8;
      sctx.beginPath();
      sctx.arc(mid, mid, mid - 1.5, 0, Math.PI * 2);
      sctx.stroke();
      if (tier === 'S') {
        sctx.save();
        sctx.translate(mid, mid);
        sctx.rotate(Math.PI / 4);
        drawStar(sctx, 0, 0, 10, colors[0]);
        sctx.restore();
      }
      drawStar(sctx, mid, mid, radius, colors[0]);
      drawStar(sctx, mid, mid, radius * .65, colors[1]);

      return off;
    }

    function ensureSprites(cell, dpr) {
      if (sprites && spriteCacheDpr === dpr) return sprites;
      spriteCacheDpr = dpr;
      sprites = {
        S: makeSprite('S', cell, dpr),
        A: makeSprite('A', cell, dpr),
        B: makeSprite('B', cell, dpr)
      };
      return sprites;
    }

    function drawFrame(now) {
      var size = 320;
      var dpr = Math.min(2, root.devicePixelRatio || 1);
      if (canvas.width !== size * dpr) {
        canvas.width = size * dpr;
        canvas.height = size * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      var pad = 6;
      var gap = 4;
      var cell = (size - pad * 2 - gap * 9) / 10;
      var spMap = ensureSprites(cell, dpr);
      var elapsed = now - animStart;
      var reduceMotion = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var animating = !reduceMotion && elapsed < 650;

      for (var idx = 0; idx < 100; idx++) {
        var row = Math.floor(idx / 10);
        var col = idx % 10;
        var x = pad + col * (cell + gap);
        var y = pad + row * (cell + gap);
        var tier = items[idx] || 'B';
        var sprite = spMap[tier];

        if (!animating) {
          ctx.drawImage(sprite, x, y, cell, cell);
          continue;
        }

        var delay = (row + col) * 24;
        var progress = Math.min(1, Math.max(0, (elapsed - delay) / 220));
        if (progress <= 0) continue;
        var scale = 0.65 + 0.35 * (1 - Math.pow(1 - progress, 3));

        ctx.save();
        ctx.globalAlpha = progress;
        ctx.translate(x + cell / 2, y + cell / 2);
        ctx.scale(scale, scale);
        ctx.drawImage(sprite, -cell / 2, -cell / 2, cell, cell);
        ctx.restore();
      }

      if (animating) {
        rafId = root.requestAnimationFrame(drawFrame);
      } else {
        rafId = null;
      }
    }

    function update(tiles, forceReplay) {
      var changed = !tiles || tiles[0] !== currentTiles[0] || tiles[1] !== currentTiles[1] || tiles[2] !== currentTiles[2];
      if (tiles) currentTiles = [tiles[0], tiles[1], tiles[2]];
      items = buildItems(currentTiles);
      if (forceReplay || changed) {
        animStart = performance.now();
        if (rafId) root.cancelAnimationFrame(rafId);
        rafId = root.requestAnimationFrame(drawFrame);
      } else {
        drawFrame(performance.now());
      }
    }

    function setSorted(flag) {
      sorted = !!flag;
      items = buildItems(currentTiles);
      animStart = performance.now();
      if (rafId) root.cancelAnimationFrame(rafId);
      rafId = root.requestAnimationFrame(drawFrame);
    }

    function replay() {
      update(currentTiles, true);
    }

    return {
      update: update,
      setSorted: setSorted,
      replay: replay,
      isSorted: function () { return sorted; }
    };
  }

  root.GenshinWall = { create: createWishWall };
})(typeof window !== 'undefined' ? window : this);
