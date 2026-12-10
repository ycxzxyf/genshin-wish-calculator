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

    // Share dialog with client-side Canvas PNG card generator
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

        // Background gradient
        var bg = ctx.createLinearGradient(0, 0, W, H);
        bg.addColorStop(0, '#090d1a');
        bg.addColorStop(0.55, '#121931');
        bg.addColorStop(1, '#1a1530');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        // Border
        ctx.strokeStyle = '#32416a';
        ctx.lineWidth = 2;
        ctx.strokeRect(10, 10, W - 20, H - 20);

        // Header
        ctx.fillStyle = '#f3c969';
        ctx.font = '800 22px "PingFang SC", system-ui, sans-serif';
        ctx.fillText(c.title + ' · 5.0+', 34, 52);

        ctx.fillStyle = '#9aa6c7';
        ctx.font = '500 13px "PingFang SC", system-ui, sans-serif';
        ctx.fillText(snap.targetLine, 34, 78);

        // Big Hero %
        var pctStr = (snap.allProb * 100).toFixed(1) + '%';
        var pctGrad = ctx.createLinearGradient(34, 120, 320, 210);
        if (snap.allProb >= 0.9) {
          pctGrad.addColorStop(0, '#f79ad3');
          pctGrad.addColorStop(0.5, '#c699ff');
          pctGrad.addColorStop(1, '#f6d379');
        } else {
          pctGrad.addColorStop(0, '#ffd97d');
          pctGrad.addColorStop(1, '#f2a93b');
        }
        ctx.fillStyle = pctGrad;
        ctx.font = '800 italic 88px "Outfit", "PingFang SC", system-ui, sans-serif';
        ctx.fillText(pctStr, 34, 195);

        ctx.fillStyle = '#e8ecf8';
        ctx.font = '600 15px "PingFang SC", system-ui, sans-serif';
        ctx.fillText(snap.budgetLine, 34, 232);

        // Right 3-tier box
        ctx.fillStyle = 'rgba(10, 14, 26, 0.72)';
        ctx.beginPath();
        ctx.roundRect(410, 105, 316, 155, 12);
        ctx.fill();
        ctx.strokeStyle = '#2a3759';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        var tiers = [
          { label: c.legendS, val: (snap.pS * 100).toFixed(2) + '%', col: '#f2a93b', y: 145 },
          { label: c.legendA, val: (snap.pA * 100).toFixed(2) + '%', col: '#c97df2', y: 190 },
          { label: c.legendB, val: (snap.pB * 100).toFixed(2) + '%', col: '#4c8dff', y: 235 }
        ];
        tiers.forEach(function (t) {
          ctx.fillStyle = t.col;
          ctx.beginPath();
          ctx.arc(434, t.y - 5, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#d8def0';
          ctx.font = '600 15px "PingFang SC", system-ui, sans-serif';
          ctx.fillText(t.label, 452, t.y);
          ctx.fillStyle = '#ffffff';
          ctx.font = '700 17px "Outfit", system-ui, sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(t.val, 704, t.y);
          ctx.textAlign = 'left';
        });

        // Milestone chips row
        var mx = 34;
        var my = 284;
        snap.milestones.slice(0, 4).forEach(function (m) {
          ctx.fillStyle = m.met ? 'rgba(130, 224, 110, 0.14)' : 'rgba(255, 255, 255, 0.05)';
          ctx.beginPath();
          ctx.roundRect(mx, my, 162, 68, 10);
          ctx.fill();
          ctx.strokeStyle = m.met ? '#82e06e' : '#2a3759';
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.fillStyle = '#9aa6c7';
          ctx.font = '600 12px "PingFang SC", system-ui, sans-serif';
          ctx.fillText(Math.round(m.q * 100) + '% 分位线', mx + 14, my + 24);
          ctx.fillStyle = '#ffffff';
          ctx.font = '800 20px "Outfit", system-ui, sans-serif';
          ctx.fillText(m.pulls + ' 抽', mx + 14, my + 52);
          mx += 174;
        });

        // Footer
        ctx.fillStyle = '#7e8ab0';
        ctx.font = '500 12px "PingFang SC", system-ui, sans-serif';
        ctx.fillText(
          c.langBtn === '中文'
            ? 'Capturing Radiance Conservative Model (BV13XBiYZErT) · 1 Fate Point & Bellman MDP'
            : '捕获明光保守模型 (BV13XBiYZErT) · 武器池 1 命定值 & 动态规划',
          34,
          388
        );
        if (includeLink) {
          ctx.fillStyle = '#f3c969';
          ctx.font = '500 11.5px "Outfit", system-ui, sans-serif';
          ctx.fillText(snap.shareUrl.slice(0, 88), 34, 412);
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
