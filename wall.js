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

    function drawStar(x, y, r, color, glow) {
      ctx.save();
      ctx.translate(x, y);
      if (glow) {
        ctx.shadowColor = glow;
        ctx.shadowBlur = 6;
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      for (var i = 0; i < 8; i++) {
        var rad = i % 2 === 0 ? r : r * 0.34;
        var ang = (i * Math.PI) / 4 - Math.PI / 2;
        var px = Math.cos(ang) * rad;
        var py = Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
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
      var elapsed = now - animStart;
      var reduceMotion = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var animating = !reduceMotion && elapsed < 650;

      for (var idx = 0; idx < 100; idx++) {
        var row = Math.floor(idx / 10);
        var col = idx % 10;
        var x = pad + col * (cell + gap);
        var y = pad + row * (cell + gap);
        var tier = items[idx] || 'B';

        var delay = (row + col) * 24;
        var progress = reduceMotion ? 1 : Math.min(1, Math.max(0, (elapsed - delay) / 220));
        var scale = 0.65 + 0.35 * (1 - Math.pow(1 - progress, 3));
        var alpha = progress;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(x + cell / 2, y + cell / 2);
        ctx.scale(scale, scale);
        ctx.translate(-cell / 2, -cell / 2);

        // Sunlit Ivory & Gold Wish Crystal palette
        var bgTop, bgBot, borderCol, label, badgeCol;
        if (tier === 'S') {
          bgTop = '#ffe9a8';
          bgBot = '#e5a734';
          borderCol = '#b87b16';
          label = '★';
          badgeCol = '#fffdf6';
        } else if (tier === 'A') {
          bgTop = '#f3e8ff';
          bgBot = '#cfa9f4';
          borderCol = '#8a4ec7';
          label = '-1';
          badgeCol = '#5a248f';
        } else {
          bgTop = '#e8f1fe';
          bgBot = '#b1cff7';
          borderCol = '#3d76cc';
          label = '-2';
          badgeCol = '#1f4987';
        }

        var grad = ctx.createLinearGradient(0, 0, 0, cell);
        grad.addColorStop(0, bgTop);
        grad.addColorStop(1, bgBot);
        ctx.fillStyle = grad;

        var rad = 5;
        ctx.beginPath();
        ctx.roundRect(0, 0, cell, cell, rad);
        ctx.fill();

        ctx.lineWidth = 1.25;
        ctx.strokeStyle = borderCol;
        ctx.stroke();

        // Top sunlit porcelain highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
        ctx.beginPath();
        ctx.roundRect(1.5, 1.5, cell - 3, cell * 0.34, 3);
        ctx.fill();

        if (tier === 'S') {
          drawStar(cell / 2, cell / 2, cell * 0.33, '#fffdf6', 'rgba(184, 123, 22, 0.55)');
        } else {
          ctx.fillStyle = badgeCol;
          ctx.font = '800 11px "Outfit", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, cell / 2, cell / 2 + 0.5);
        }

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
