(function (root) {
  'use strict';

  function initDialogs(opts) {
    var favDialog = opts.favDialog;
    var shareDialog = opts.shareDialog;
    var getSnapshot = opts.getSnapshot;
    var getCopy = opts.getCopy;

    // Bookmark dialog
    if (favDialog) {
      var favClose = favDialog.querySelector('#favCloseBtn');
      var favCopyBtn = favDialog.querySelector('#favCopyUrlBtn');
      var favMsg = favDialog.querySelector('#favCopyMsg');
      var favShortcut = favDialog.querySelector('#favShortcutKey');

      if (favShortcut && /Mac|iPhone|iPad/i.test(navigator.platform || '')) {
        favShortcut.textContent = '⌘ + D';
      }
      favClose.addEventListener('click', function () { favDialog.close(); });
      favDialog.addEventListener('click', function (e) { if (e.target === favDialog) favDialog.close(); });
      favCopyBtn.addEventListener('click', function () {
        var url = root.location.href;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(function () {
            favMsg.textContent = getCopy().favCopied;
            setTimeout(function () { favMsg.textContent = ''; }, 2200);
          });
        }
      });
    }

    // Share dialog with client-side Canvas PNG card generator (Genshin Sky & Ivory-Gold Wish Banner style)
    if (shareDialog) {
      var canvas = shareDialog.querySelector('#shareCardCanvas');
      var shareClose = shareDialog.querySelector('#shareCloseBtn');
      var saveBtn = shareDialog.querySelector('#shareSaveBtn');
      var copyImgBtn = shareDialog.querySelector('#shareCopyImgBtn');
      var copyLinkBtn = shareDialog.querySelector('#shareCopyLinkBtn');
      var shareStatus = shareDialog.querySelector('#shareStatusMsg');

      function renderCard() {
        var snap = getSnapshot();
        var c = getCopy();
        var includeLink = shareDialog.querySelector('input[name="shareMode"]:checked').value === 'link';

        var W = 760;
        var H = 446;
        canvas.width = W;
        canvas.height = H;
        var ctx = canvas.getContext('2d');

        // Outer Cerulean Sky Margin
        var skyBg = ctx.createLinearGradient(0, 0, W, H);
        skyBg.addColorStop(0, '#5a8ed1');
        skyBg.addColorStop(0.55, '#8bb9e6');
        skyBg.addColorStop(1, '#cde3f7');
        ctx.fillStyle = skyBg;
        ctx.fillRect(0, 0, W, H);

        // Warm Ivory Parchment Banner Card
        ctx.fillStyle = '#faf7f0';
        ctx.beginPath();
        ctx.roundRect(14, 14, W - 28, H - 28, 16);
        ctx.fill();

        // Double Antique-Gold Frame
        ctx.strokeStyle = '#cfa95c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(14, 14, W - 28, H - 28, 16);
        ctx.stroke();

        ctx.strokeStyle = '#eadcc0';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(21, 21, W - 42, H - 42, 11);
        ctx.stroke();

        // Corner 4-point gold stars
        function drawCornerStar(cx, cy) {
          ctx.fillStyle = '#d4a64a';
          ctx.beginPath();
          for (var i = 0; i < 8; i++) {
            var r = i % 2 === 0 ? 5.5 : 1.8;
            var ang = (i * Math.PI) / 4 - Math.PI / 2;
            var px = cx + Math.cos(ang) * r;
            var py = cy + Math.sin(ang) * r;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
        }
        drawCornerStar(34, 34);
        drawCornerStar(W - 34, 34);

        // Header
        ctx.fillStyle = '#986919';
        ctx.font = '800 21px "PingFang SC", system-ui, sans-serif';
        ctx.fillText(c.title + ' · 5.0+', 48, 52);

        ctx.fillStyle = '#555e70';
        ctx.font = '600 13px "PingFang SC", system-ui, sans-serif';
        ctx.fillText(snap.targetLine, 48, 78);

        // Big Hero %
        var pctStr = (snap.allProb * 100).toFixed(1) + '%';
        var pctGrad = ctx.createLinearGradient(44, 120, 320, 210);
        if (snap.allProb >= 0.9) {
          pctGrad.addColorStop(0, '#cf54a9');
          pctGrad.addColorStop(0.5, '#7d59df');
          pctGrad.addColorStop(1, '#c98a1e');
        } else {
          pctGrad.addColorStop(0, '#d89b2b');
          pctGrad.addColorStop(1, '#a66b10');
        }
        ctx.fillStyle = pctGrad;
        ctx.font = '800 italic 86px "Outfit", "PingFang SC", system-ui, sans-serif';
        ctx.fillText(pctStr, 44, 195);

        ctx.fillStyle = '#2f3542';
        ctx.font = '700 15px "PingFang SC", system-ui, sans-serif';
        ctx.fillText(snap.budgetLine, 44, 232);

        // Right 3-tier Alabaster Box
        ctx.fillStyle = '#efe9dc';
        ctx.beginPath();
        ctx.roundRect(410, 102, 310, 155, 12);
        ctx.fill();
        ctx.strokeStyle = '#d8c7a3';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        var tiers = [
          { label: c.legendS, val: (snap.pS * 100).toFixed(2) + '%', col: '#c9851e', y: 142 },
          { label: c.legendA, val: (snap.pA * 100).toFixed(2) + '%', col: '#8a4ec7', y: 187 },
          { label: c.legendB, val: (snap.pB * 100).toFixed(2) + '%', col: '#3875d1', y: 232 }
        ];
        tiers.forEach(function (t) {
          ctx.fillStyle = t.col;
          ctx.beginPath();
          ctx.arc(434, t.y - 5, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#2f3542';
          ctx.font = '700 15px "PingFang SC", system-ui, sans-serif';
          ctx.fillText(t.label, 452, t.y);
          ctx.fillStyle = '#2f3542';
          ctx.font = '800 17px "Outfit", system-ui, sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(t.val, 698, t.y);
          ctx.textAlign = 'left';
        });

        // Milestone chips row
        var mx = 44;
        var my = 282;
        snap.milestones.slice(0, 4).forEach(function (m) {
          ctx.fillStyle = m.met ? 'rgba(41, 135, 78, 0.12)' : '#ffffff';
          ctx.beginPath();
          ctx.roundRect(mx, my, 160, 68, 10);
          ctx.fill();
          ctx.strokeStyle = m.met ? '#29874e' : '#d8c7a3';
          ctx.lineWidth = 1.2;
          ctx.stroke();

          ctx.fillStyle = '#6f788b';
          ctx.font = '700 12px "PingFang SC", system-ui, sans-serif';
          ctx.fillText(Math.round(m.q * 100) + '% 分位线', mx + 14, my + 24);
          ctx.fillStyle = '#2f3542';
          ctx.font = '800 20px "Outfit", system-ui, sans-serif';
          ctx.fillText(m.pulls + ' 抽', mx + 14, my + 52);
          mx += 172;
        });

        // Footer
        ctx.fillStyle = '#6f788b';
        ctx.font = '600 12px "PingFang SC", system-ui, sans-serif';
        ctx.fillText(
          c.langBtn === '中文'
            ? 'Capturing Radiance Conservative Model (BV13XBiYZErT) · 1 Fate Point & Bellman MDP'
            : '捕获明光保守模型 (BV13XBiYZErT) · 武器池 1 命定值 & 动态规划',
          44,
          388
        );
        if (includeLink) {
          ctx.fillStyle = '#986919';
          ctx.font = '600 11.5px "Outfit", system-ui, sans-serif';
          ctx.fillText(snap.shareUrl.slice(0, 86), 44, 412);
        }
      }

      shareDialog.querySelectorAll('input[name="shareMode"]').forEach(function (r) {
        r.addEventListener('change', renderCard);
      });
      shareClose.addEventListener('click', function () { shareDialog.close(); });
      shareDialog.addEventListener('click', function (e) { if (e.target === shareDialog) shareDialog.close(); });

      saveBtn.addEventListener('click', function () {
        var a = document.createElement('a');
        a.download = 'genshin-wish-odds.png';
        a.href = canvas.toDataURL('image/png');
        a.click();
      });

      copyImgBtn.addEventListener('click', function () {
        if (!canvas.toBlob || !navigator.clipboard || typeof ClipboardItem === 'undefined') return;
        canvas.toBlob(function (blob) {
          if (!blob) return;
          navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(function () {
            shareStatus.textContent = getCopy().shareImgCopied;
            setTimeout(function () { shareStatus.textContent = ''; }, 2200);
          }).catch(function () {});
        });
      });

      copyLinkBtn.addEventListener('click', function () {
        var snap = getSnapshot();
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(snap.shareUrl).then(function () {
            shareStatus.textContent = getCopy().shareLinkCopied;
            setTimeout(function () { shareStatus.textContent = ''; }, 2200);
          });
        }
      });
    }

    return {
      openFav: function () { if (favDialog) favDialog.showModal(); },
      openShare: function () {
        if (shareDialog) {
          shareDialog.showModal();
          var r = shareDialog.querySelector('input[name="shareMode"]:checked');
          if (r) r.dispatchEvent(new Event('change'));
        }
      }
    };
  }

  root.GenshinDialogs = { init: initDialogs };
})(typeof window !== 'undefined' ? window : this);
