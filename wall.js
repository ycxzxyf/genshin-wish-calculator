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

      var bgTop, bgMid, bgBot, borderCol, innerCol, label, badgeCol;
      if (tier === 'S') {
        bgTop = '#fff3c4';
        bgMid = '#f3c14d';
        bgBot = '#d48c1c';
        borderCol = '#a66d11';
        innerCol = 'rgba(255, 250, 232, 0.72)';
        label = '★';
        badgeCol = '#ffffff';
      } else if (tier === 'A') {
        bgTop = '#f9f0ff';
        bgMid = '#dcbcf8';
        bgBot = '#b380e6';
        borderCol = '#7c42b8';
        innerCol = 'rgba(255, 255, 255, 0.65)';
        label = '-1';
        badgeCol = '#4d1b7d';
      } else {
        bgTop = '#f0f7ff';
        bgMid = '#c4ddfa';
        bgBot = '#8bb8ee';
        borderCol = '#356bbd';
        innerCol = 'rgba(255, 255, 255, 0.65)';
        label = '-2';
        badgeCol = '#193f78';
      }

      var grad = sctx.createLinearGradient(0, 0, 0, cell);
      grad.addColorStop(0, bgTop);
      grad.addColorStop(0.55, bgMid);
      grad.addColorStop(1, bgBot);
      sctx.fillStyle = grad;

      var rad = 5;
      sctx.beginPath();
      sctx.roundRect(0.5, 0.5, cell - 1, cell - 1, rad);
      sctx.fill();

      // Diagonal faceted crystal sheen
      sctx.save();
      sctx.beginPath();
      sctx.roundRect(1.5, 1.5, cell - 3, cell - 3, rad - 1);
      sctx.clip();
      sctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      sctx.beginPath();
      sctx.moveTo(0, 0);
      sctx.lineTo(cell * 0.75, 0);
      sctx.lineTo(0, cell * 0.75);
      sctx.closePath();
      sctx.fill();
      sctx.restore();

      // Double jewel bezel
      sctx.lineWidth = 1.25;
      sctx.strokeStyle = borderCol;
      sctx.beginPath();
      sctx.roundRect(0.6, 0.6, cell - 1.2, cell - 1.2, rad);
      sctx.stroke();

      sctx.lineWidth = 0.8;
      sctx.strokeStyle = innerCol;
      sctx.beginPath();
      sctx.roundRect(2, 2, cell - 4, cell - 4, rad - 1.2);
      sctx.stroke();

      if (tier === 'S') {
        // Subtle inner golden glow ring + corner dots + layered 4-point Wish star
        sctx.strokeStyle = 'rgba(255, 248, 214, 0.55)';
        sctx.lineWidth = 0.9;
        sctx.beginPath();
        sctx.arc(cell / 2, cell / 2, cell * 0.34, 0, Math.PI * 2);
        sctx.stroke();

        sctx.fillStyle = '#fff5cb';
        [[4.2, 4.2], [cell - 4.2, 4.2], [4.2, cell - 4.2], [cell - 4.2, cell - 4.2]].forEach(function (pt) {
          sctx.beginPath();
          sctx.arc(pt[0], pt[1], 0.9, 0, Math.PI * 2);
          sctx.fill();
        });

        drawStar(sctx, cell / 2, cell / 2, cell * 0.36, '#fff0b3');
        drawStar(sctx, cell / 2, cell / 2, cell * 0.27, '#ffffff');
      } else {
        sctx.fillStyle = badgeCol;
        sctx.font = '800 11px "Outfit", system-ui, sans-serif';
        sctx.textAlign = 'center';
        sctx.textBaseline = 'middle';
        sctx.fillText(label, cell / 2, cell / 2 + 0.5);
      }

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
