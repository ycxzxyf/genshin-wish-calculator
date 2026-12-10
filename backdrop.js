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
    var stars = [];
    var rafId = null;

    function buildStars() {
      var count = Math.min(120, Math.max(48, Math.floor((width * height) / 18000)));
      stars = [];
      for (var i = 0; i < count; i++) {
        var isGold = i % 5 === 0;
        var isViolet = i % 9 === 0;
        stars.push({
          x: Math.random() * width,
          y: Math.random() * height,
          r: 0.7 + Math.random() * 1.6,
          alpha: 0.14 + Math.random() * 0.42,
          phase: Math.random() * Math.PI * 2,
          speed: 0.4 + Math.random() * 0.9,
          color: isGold ? '243,201,105' : (isViolet ? '194,148,255' : '168,198,255'),
          cross: i % 14 === 0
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
      buildStars();
      draw(0);
    }

    function draw(time) {
      ctx.clearRect(0, 0, width, height);

      // Subtle atmospheric constellations / geometric rings
      ctx.save();
      ctx.strokeStyle = 'rgba(243, 201, 105, 0.035)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(width * 0.82, height * 0.16, Math.min(width, height) * 0.28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(width * 0.82, height * 0.16, Math.min(width, height) * 0.36, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Faint diagonal marquee typography
      ctx.save();
      ctx.translate(width * 0.5, height * 0.25);
      ctx.rotate(-10 * Math.PI / 180);
      ctx.font = '800 italic 88px "Outfit", "PingFang SC", system-ui, sans-serif';
      ctx.fillStyle = 'rgba(243, 201, 105, 0.022)';
      ctx.textAlign = 'center';
      ctx.fillText('CAPTURING RADIANCE · EPITOMIZED PATH · EVENT WISH', 0, 0);
      ctx.fillText('GENSHIN IMPACT 5.0+ · INTERTWINED FATE · PROBABILITY', 120, 140);
      ctx.restore();

      var t = time * 0.001;
      for (var i = 0; i < stars.length; i++) {
        var s = stars[i];
        var pulse = reduceMotion ? 1 : (0.65 + 0.35 * Math.sin(t * s.speed + s.phase));
        var a = s.alpha * pulse;
        ctx.fillStyle = 'rgba(' + s.color + ',' + a.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();

        if (s.cross) {
          var len = s.r * 3.8;
          ctx.strokeStyle = 'rgba(' + s.color + ',' + (a * 0.7).toFixed(3) + ')';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(s.x - len, s.y);
          ctx.lineTo(s.x + len, s.y);
          ctx.moveTo(s.x, s.y - len);
          ctx.lineTo(s.x, s.y + len);
          ctx.stroke();
        }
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
