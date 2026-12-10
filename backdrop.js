(function (root) {
  'use strict';

  function initBackdrop(canvas) {
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var reduceMotion = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var width = 0;
    var height = 0;
    var dpr = 1;
    var clouds = [];
    var motes = [];
    var rafId = null;

    function buildScene() {
      var cloudCount = Math.min(26, Math.max(12, Math.floor(width / 75)));
      clouds = [];
      for (var i = 0; i < cloudCount; i++) {
        clouds.push({
          x: Math.random() * (width + 400) - 200,
          y: height * (0.08 + Math.random() * 0.85),
          rx: 95 + Math.random() * 190,
          ry: 36 + Math.random() * 68,
          alpha: 0.14 + Math.random() * 0.24,
          speed: 3 + Math.random() * 6
        });
      }

      var moteCount = Math.min(54, Math.max(24, Math.floor((width * height) / 36000)));
      motes = [];
      for (var j = 0; j < moteCount; j++) {
        motes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          r: 1.2 + Math.random() * 2.4,
          alpha: 0.22 + Math.random() * 0.45,
          phase: Math.random() * Math.PI * 2,
          speed: 0.5 + Math.random() * 0.9,
          drift: 4 + Math.random() * 9,
          isGold: j % 3 !== 0
        });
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
      buildScene();
      draw(0);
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

    function draw(time) {
      var t = time * 0.001;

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
      for (var i = 0; i < clouds.length; i++) {
        var cl = clouds[i];
        var cx = reduceMotion ? cl.x : (((cl.x + t * cl.speed) % (width + 440)) - 220);
        var grad = ctx.createRadialGradient(cx, cl.y, cl.ry * 0.15, cx, cl.y, cl.rx);
        grad.addColorStop(0, 'rgba(255, 255, 255, ' + cl.alpha.toFixed(3) + ')');
        grad.addColorStop(0.55, 'rgba(244, 249, 255, ' + (cl.alpha * 0.65).toFixed(3) + ')');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.save();
        ctx.translate(cx, cl.y);
        ctx.scale(1, cl.ry / cl.rx);
        ctx.translate(-cx, -cl.y);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cl.y, cl.rx, 0, Math.PI * 2);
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

      // Tiny golden & white 4-point wish motes
      for (var j = 0; j < motes.length; j++) {
        var m = motes[j];
        var my = reduceMotion ? m.y : ((m.y - t * m.drift + height) % height);
        var pulse = reduceMotion ? 1 : (0.55 + 0.45 * Math.sin(t * m.speed + m.phase));
        var col = m.isGold
          ? 'rgba(235, 195, 108, ' + (m.alpha * pulse).toFixed(3) + ')'
          : 'rgba(255, 255, 255, ' + (m.alpha * pulse).toFixed(3) + ')';
        drawFourPointStar(m.x, my, m.r * 2.1, col);
      }
    }

    function loop(now) {
      draw(now);
      rafId = root.requestAnimationFrame(loop);
    }

    resize();
    root.addEventListener('resize', resize);
    if (!reduceMotion) {
      rafId = root.requestAnimationFrame(loop);
    }
    return {
      destroy: function () {
        if (rafId) root.cancelAnimationFrame(rafId);
        root.removeEventListener('resize', resize);
      }
    };
  }

  root.GenshinBackdrop = { init: initBackdrop };
})(typeof window !== 'undefined' ? window : this);
