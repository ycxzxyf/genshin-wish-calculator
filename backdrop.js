(function (root) {
  'use strict';

  function initBackdrop(canvas) {
    if (!canvas) return;
    var ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    var width = 0;
    var height = 0;
    var dpr = 1;
    var resizeTimer = null;

    function seededRand(seed) {
      var s = seed >>> 0;
      return function () {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
    }

    function drawFourPointStar(x, y, r, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (var i = 0; i < 8; i++) {
        var rad = i % 2 === 0 ? r : r * 0.28;
        var ang = (i * Math.PI) / 4 - Math.PI / 2;
        var px = x + Math.cos(ang) * rad;
        var py = y + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }

    function drawStaticSky() {
      var rand = seededRand(20240905);

      // Luminous Teyvat Cerulean Blue-White Sky Gradient
      var sky = ctx.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(0, '#5485c7');
      sky.addColorStop(0.45, '#89b7e5');
      sky.addColorStop(0.82, '#d3e7f8');
      sky.addColorStop(1, '#f0f6fc');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);

      // Upper-left deep azure cloud depth (echoing Genshin Wish screen atmospheric depth)
      var depth = ctx.createRadialGradient(width * 0.16, height * 0.12, 10, width * 0.16, height * 0.12, Math.max(width, height) * 0.36);
      depth.addColorStop(0, 'rgba(29, 58, 112, 0.48)');
      depth.addColorStop(0.55, 'rgba(42, 82, 146, 0.22)');
      depth.addColorStop(1, 'rgba(84, 133, 199, 0)');
      ctx.fillStyle = depth;
      ctx.fillRect(0, 0, width, height);

      // Warm sunlit upper-right glow
      var sun = ctx.createRadialGradient(width * 0.84, height * 0.12, 10, width * 0.84, height * 0.12, Math.max(width, height) * 0.42);
      sun.addColorStop(0, 'rgba(255, 250, 232, 0.45)');
      sun.addColorStop(0.5, 'rgba(255, 245, 214, 0.14)');
      sun.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, width, height);

      // Soft painted cumulus cloud puffs
      var cloudCount = Math.min(24, Math.max(12, Math.floor(width / 80)));
      for (var i = 0; i < cloudCount; i++) {
        var cx = rand() * (width + 240) - 120;
        var cy = height * (0.08 + rand() * 0.85);
        var rx = 95 + rand() * 190;
        var ry = 36 + rand() * 68;
        var alpha = 0.14 + rand() * 0.24;

        var grad = ctx.createRadialGradient(cx, cy, ry * 0.15, cx, cy, rx);
        grad.addColorStop(0, 'rgba(255, 255, 255, ' + alpha.toFixed(3) + ')');
        grad.addColorStop(0.55, 'rgba(244, 249, 255, ' + (alpha * 0.65).toFixed(3) + ')');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1, ry / rx);
        ctx.translate(-cx, -cy);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Celestial astrolabe rings
      ctx.save();
      var ringX = width * 0.82;
      var ringY = height * 0.18;
      var baseR = Math.min(width, height) * 0.28;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(ringX, ringY, baseR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(218, 180, 102, 0.24)';
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.arc(ringX, ringY, baseR * 1.28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Subtle diagonal translucent white typography
      ctx.save();
      ctx.translate(width * 0.5, height * 0.28);
      ctx.rotate(-9 * Math.PI / 180);
      ctx.font = '800 italic 84px "Outfit", "PingFang SC", system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.textAlign = 'center';
      ctx.fillText('CAPTURING RADIANCE · EPITOMIZED PATH · EVENT WISH', 0, 0);
      ctx.fillText('GENSHIN IMPACT 5.0+ · INTERTWINED FATE · CELESTIA', 110, 130);
      ctx.restore();

      // Golden & white 4-point wish sparkles
      var moteCount = Math.min(54, Math.max(24, Math.floor((width * height) / 36000)));
      for (var j = 0; j < moteCount; j++) {
        var mx = rand() * width;
        var my = rand() * height;
        var mr = 1.2 + rand() * 2.4;
        var ma = 0.26 + rand() * 0.42;
        var isGold = j % 3 !== 0;
        var col = isGold
          ? 'rgba(235, 195, 108, ' + ma.toFixed(3) + ')'
          : 'rgba(255, 255, 255, ' + ma.toFixed(3) + ')';
        drawFourPointStar(mx, my, mr * 2.1, col);
      }
    }

    function resize() {
      dpr = Math.min(1.5, root.devicePixelRatio || 1);
      width = root.innerWidth || 1280;
      height = root.innerHeight || 800;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawStaticSky();
    }

    function onResize() {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 150);
    }

    resize();
    root.addEventListener('resize', onResize);

    return {
      destroy: function () {
        if (resizeTimer) clearTimeout(resizeTimer);
        root.removeEventListener('resize', onResize);
      }
    };
  }

  root.GenshinBackdrop = { init: initBackdrop };
})(typeof window !== 'undefined' ? window : this);
