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

    // Share dialog with an offline Canvas PNG renderer.
    if (shareDialog) {
      var canvas = shareDialog.querySelector('#shareCardCanvas');
      if (root.location.protocol === 'file:') {
        shareDialog.querySelector('input[name="shareMode"][value="clean"]').checked = true;
      }
      var shareClose = shareDialog.querySelector('#shareCloseBtn');
      var saveBtn = shareDialog.querySelector('#shareSaveBtn');
      var copyImgBtn = shareDialog.querySelector('#shareCopyImgBtn');
      var copyLinkBtn = shareDialog.querySelector('#shareCopyLinkBtn');
      var shareStatus = shareDialog.querySelector('#shareStatusMsg');

      // A self-contained vector scene keeps PNG export available on file:// as well.
      function renderCard() {
        var snap = getSnapshot();
        var c = getCopy();
        var en = c.langBtn === '中文';
        var includeLink = shareDialog.querySelector('input[name="shareMode"]:checked').value === 'link';
        var W = 760, H = includeLink ? 452 : 406;
        canvas.width = W * 2;
        canvas.height = H * 2;
        var ctx = canvas.getContext('2d');
        ctx.scale(2, 2);
        var serif = 'Cambria, "Noto Serif SC", "Songti SC", serif';
        var sans = '"Segoe UI", "Microsoft YaHei", sans-serif';
        var gold = '#ffdc9b', pale = '#fff1d0', mist = '#c0d2f1';

        function label(str, x, y, font, color, align, width) {
          ctx.font = font;
          ctx.fillStyle = color;
          ctx.textAlign = align || 'left';
          ctx.fillText(str, x, y, width || 690);
        }
        function star(x, y, r, color) {
          ctx.beginPath();
          for (var i = 0; i < 8; i++) {
            var a = Math.PI * i / 4, length = i % 2 ? r * 0.32 : r;
            ctx.lineTo(x + length * Math.cos(a), y + length * Math.sin(a));
          }
          ctx.closePath();
          ctx.fillStyle = color;
          ctx.fill();
        }
        function frame(x, y, w, h, fill, edge) {
          ctx.beginPath();
          ctx.roundRect(x, y, w, h, 8);
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.strokeStyle = edge;
          ctx.stroke();
        }
        var sky = ctx.createLinearGradient(0, 0, W, H);
        sky.addColorStop(0, '#0a183e');
        sky.addColorStop(.6, '#233d76');
        sky.addColorStop(1, '#36255e');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, W, H);
        for (var j = 1; j < 224; j++) {
          star((j * 3797) % W, (j * j * 41) % H, j % 15 ? 1.25 : 3.7, '#f2f6ffaa');
        }
        ctx.strokeStyle = '#edd1912b';
        [126,138,158,202].forEach(function (radius) {
          ctx.beginPath();
          ctx.arc(668, 56, radius, 0, Math.PI * 2);
          ctx.stroke();
        });
        frame(10, 10, W - 20, H - 20, '#00000000', gold);
        frame(15, 15, W - 30, H - 30, '#00000000', '#fbe5b360');
        [16, W-16].forEach(function (x) { star(x,16,9,gold); star(x,H-16,9,gold); });
        star(48, 48, 13, gold);
        label(c.title, 71, 57, '700 24px ' + serif, pale);
        label('GENSHIN   /   WISH   ·   5.0+', 714, 54, '600 14px ' + serif, gold, 'right');
        label(c.heroTitle, 44, 109, '600 17px ' + sans, mist);
        label((snap.allProb * 100).toFixed(1) + '%', 41, 193, '700 88px ' + serif, gold);
        label(snap.targetLine, 45, 228, '600 18px ' + sans, pale, 'left', 325);
        label(snap.budgetLine, 45, 256, '500 16px ' + sans, mist, 'left', 325);
        frame(392, 87, 322, 174, '#0b183a99', '#a5bff066');
        [[c.legendS, snap.pS, gold], [c.legendA, snap.pA, '#dab5ff'], [c.legendB, snap.pB, '#8dd7ff']].forEach(function (item, i) {
          var y = 130 + i * 51;
          star(422, y - 6, 9, item[2]);
          label(item[0], 444, y, '600 16px ' + sans, '#eef3ff');
          label((item[1] * 100).toFixed(2) + '%', 690, y, '700 23px ' + serif, item[2], 'right');
        });
        snap.milestones.forEach(function (m, i) {
          var x = 44 + i * 136;
          frame(x, 284, 126, 77, m.met ? '#235566' : '#10224db3', m.met ? '#7cdbbf' : '#bacdf066');
          label(Math.round(m.q * 100) + (en ? '% chance' : '% 概率'), x + 63, 311, '500 14px ' + sans, mist, 'center');
          label(m.pulls + (en ? ' pulls' : ' 抽'), x + 63, 342, '700 20px ' + sans, pale, 'center');
        });
        if (includeLink) {
          var url = snap.shareUrl;
          ctx.font = '12px Consolas, monospace';
          var count = Math.floor(662 / ctx.measureText('0').width);
          for (var line = 0; line < 3 && url.length; line++) {
            label(url.substring(0, count), 44, 386 + line * 17, '12px Consolas, monospace', mist);
            url = url.slice(count);
          }
        } else {
          star(W / 2, 381, 6, gold);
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
