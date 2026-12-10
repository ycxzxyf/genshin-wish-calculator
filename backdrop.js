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
        var rad = i % 2 === 0 ? r : r * 0.27;
        var ang = (i * Math.PI) / 4 - Math.PI / 2;
        var px = x + Math.cos(ang) * rad;
        var py = y + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }

    function paintVolumetricCloud(cx, cy, rx, ry, intensity) {
      // Cool sky-blue cloud shadow base
      ctx.save();
      ctx.translate(cx, cy + ry * 0.16);
      ctx.scale(1, ry / rx);
      var shad = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
      shad.addColorStop(0, 'rgba(118, 162, 214, ' + (0.28 * intensity).toFixed(3) + ')');
      shad.addColorStop(0.65, 'rgba(138, 178, 224, ' + (0.12 * intensity).toFixed(3) + ')');
      shad.addColorStop(1, 'rgba(138, 178, 224, 0)');
      ctx.fillStyle = shad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Sunlit warm cream-white top billow
      ctx.save();
      ctx.translate(cx, cy - ry * 0.08);
      ctx.scale(1, ry / rx);
      var top = ctx.createRadialGradient(-rx * 0.12, -rx * 0.12, rx * 0.08, 0, 0, rx * 0.92);
      top.addColorStop(0, 'rgba(255, 253, 246, ' + (0.72 * intensity).toFixed(3) + ')');
      top.addColorStop(0.55, 'rgba(246, 250, 255, ' + (0.42 * intensity).toFixed(3) + ')');
      top.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = top;
      ctx.beginPath();
      ctx.arc(0, 0, rx * 0.92, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawStaticSky() {
      var rand = seededRand(20240905);

      // Multi-stop daytime Celestia sky
      var sky = ctx.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(0, '#3c6db8');
      sky.addColorStop(0.28, '#6ea5de');
      sky.addColorStop(0.58, '#b4d5f3');
      sky.addColorStop(0.84, '#e4f1fc');
      sky.addColorStop(1, '#f6f9fd');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);

      // Upper-left sapphire-indigo cosmic swirl with subtle pinpoint stars
      var swirlX = width * 0.14;
      var swirlY = height * 0.12;
      var swirlR = Math.max(width, height) * 0.34;
      var depth = ctx.createRadialGradient(swirlX, swirlY, 10, swirlX, swirlY, swirlR);
      depth.addColorStop(0, 'rgba(20, 44, 96, 0.56)');
      depth.addColorStop(0.45, 'rgba(34, 68, 134, 0.28)');
      depth.addColorStop(1, 'rgba(60, 109, 184, 0)');
      ctx.fillStyle = depth;
      ctx.fillRect(0, 0, width, height);

      for (var st = 0; st < 26; st++) {
        var ang = rand() * Math.PI * 2;
        var dist = rand() * swirlR * 0.68;
        var sx = swirlX + Math.cos(ang) * dist;
        var sy = swirlY + Math.sin(ang) * dist * 0.72;
        var sa = (0.35 + rand() * 0.5) * (1 - dist / (swirlR * 0.75));
        if (sa > 0.05) {
          drawFourPointStar(sx, sy, 2 + rand() * 2.5, 'rgba(255, 250, 224, ' + sa.toFixed(3) + ')');
        }
      }

      // Warm sunlit upper-right glow & soft diagonal sunlight shafts
      var sunX = width * 0.86;
      var sunY = height * 0.08;
      var sun = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, Math.max(width, height) * 0.48);
      sun.addColorStop(0, 'rgba(255, 251, 232, 0.62)');
      sun.addColorStop(0.42, 'rgba(255, 245, 212, 0.22)');
      sun.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, width, height);

      ctx.save();
      for (var ray = 0; ray < 4; ray++) {
        var rayAng = 2.08 + ray * 0.16;
        var rayLen = Math.max(width, height) * 1.15;
        var rayGrad = ctx.createLinearGradient(sunX, sunY, sunX + Math.cos(rayAng) * rayLen, sunY + Math.sin(rayAng) * rayLen);
        rayGrad.addColorStop(0, 'rgba(255, 251, 230, 0.14)');
        rayGrad.addColorStop(0.6, 'rgba(255, 251, 230, 0.04)');
        rayGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(sunX, sunY);
        ctx.lineTo(sunX + Math.cos(rayAng - 0.035) * rayLen, sunY + Math.sin(rayAng - 0.035) * rayLen);
        ctx.lineTo(sunX + Math.cos(rayAng + 0.035) * rayLen, sunY + Math.sin(rayAng + 0.035) * rayLen);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Painted volumetric cumulus cloud banks
      var cloudCount = Math.min(24, Math.max(12, Math.floor(width / 82)));
      for (var i = 0; i < cloudCount; i++) {
        var cx = rand() * (width + 240) - 120;
        var cy = height * (0.14 + rand() * 0.82);
        var rx = 110 + rand() * 195;
        var ry = 38 + rand() * 72;
        var intensity = 0.55 + rand() * 0.45;
        paintVolumetricCloud(cx, cy, rx, ry, intensity);
      }

      // Precision Golden Celestia Astrolabe & Constellation Filigree
      ctx.save();
      var ringX = width * 0.81;
      var ringY = height * 0.21;
      var baseR = Math.min(width, height) * 0.27;

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(ringX, ringY, baseR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(222, 182, 98, 0.34)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(ringX, ringY, baseR * 0.82, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([5, 7]);
      ctx.strokeStyle = 'rgba(218, 178, 94, 0.30)';
      ctx.beginPath();
      ctx.arc(ringX, ringY, baseR * 1.24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Compass ticks every 15 degrees
      ctx.strokeStyle = 'rgba(232, 194, 114, 0.38)';
      ctx.lineWidth = 1;
      for (var deg = 0; deg < 360; deg += 15) {
        var rad = (deg * Math.PI) / 180;
        var major = deg % 45 === 0;
        var rIn = baseR * (major ? 0.94 : 0.97);
        var rOut = baseR * (major ? 1.06 : 1.025);
        ctx.beginPath();
        ctx.moveTo(ringX + Math.cos(rad) * rIn, ringY + Math.sin(rad) * rIn);
        ctx.lineTo(ringX + Math.cos(rad) * rOut, ringY + Math.sin(rad) * rOut);
        ctx.stroke();
      }

      // Constellation nodes & hairlines
      var nodes = [];
      for (var n = 0; n < 6; n++) {
        var na = (n * Math.PI) / 3 + 0.4;
        var nr = baseR * (0.55 + (n % 2) * 0.38);
        nodes.push([ringX + Math.cos(na) * nr, ringY + Math.sin(na) * nr]);
      }
      ctx.strokeStyle = 'rgba(232, 194, 114, 0.25)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      for (var k = 0; k < nodes.length - 1; k++) {
        ctx.moveTo(nodes[k][0], nodes[k][1]);
        ctx.lineTo(nodes[k + 1][0], nodes[k + 1][1]);
      }
      ctx.stroke();
      nodes.forEach(function (pt) {
        drawFourPointStar(pt[0], pt[1], 4.2, 'rgba(255, 246, 212, 0.65)');
      });
      ctx.restore();

      // Faint diagonal atmospheric typography
      ctx.save();
      ctx.translate(width * 0.5, height * 0.28);
      ctx.rotate(-9 * Math.PI / 180);
      ctx.font = '800 italic 84px "Outfit", "PingFang SC", system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.textAlign = 'center';
      ctx.fillText('CAPTURING RADIANCE · EPITOMIZED PATH · EVENT WISH', 0, 0);
      ctx.fillText('GENSHIN IMPACT 5.0+ · INTERTWINED FATE · CELESTIA', 110, 130);
      ctx.restore();

      // Golden & white 4-point wish sparkles
      var moteCount = Math.min(58, Math.max(26, Math.floor((width * height) / 32000)));
      for (var j = 0; j < moteCount; j++) {
        var mx = rand() * width;
        var my = rand() * height;
        var mr = 1.2 + rand() * 2.5;
        var ma = 0.28 + rand() * 0.45;
        var isGold = j % 3 !== 0;
        var col = isGold
          ? 'rgba(235, 195, 108, ' + ma.toFixed(3) + ')'
          : 'rgba(255, 255, 255, ' + ma.toFixed(3) + ')';
        drawFourPointStar(mx, my, mr * 2.1, col);
      }
    }

    function resize() {
      dpr = Math.min(2, root.devicePixelRatio || 1);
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
