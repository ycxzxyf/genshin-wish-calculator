(function (root) {
  'use strict';

  var STORAGE_KEY = 'genshin_wish_plan_v1';
  var TOPUP_TIERS = [
    { rmb: 6, base: 60, bonus: 60 },
    { rmb: 30, base: 300, bonus: 300 },
    { rmb: 98, base: 980, bonus: 980 },
    { rmb: 198, base: 1980, bonus: 1980 },
    { rmb: 328, base: 3280, bonus: 3280 },
    { rmb: 648, base: 6480, bonus: 6480 }
  ];

  function addDaysStr(days) {
    var d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + days);
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var dd = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + dd;
  }

  function daysUntil(dateStr) {
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    var parts = String(dateStr || '').split('-');
    if (parts.length !== 3) return 42;
    var target = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (isNaN(target.getTime())) return 42;
    return Math.max(0, Math.round((target - today) / 86400000));
  }

  // Count how many 1st-of-month or 16th-of-month resets occur in (today, targetDate]
  function countMonthlyReset(days, dayOfMonth) {
    var count = 0;
    var d = new Date();
    d.setHours(0, 0, 0, 0);
    for (var i = 1; i <= days; i++) {
      var cur = new Date(d.getTime() + i * 86400000);
      if (cur.getDate() === dayOfMonth) count++;
    }
    return count;
  }

  function defaultPlan() {
    return {
      preset: 'full',
      customDate: addDaysStr(42),
      todayDone: false,
      eventOn: true,
      eventTotal: 2500,
      eventDonePct: 0,
      signInOn: true,
      signInFates: 5,
      exploreOn: true,
      explorePrimos: 600,
      livestreamOn: true,
      commOn: true,
      abyssOn: true,
      theaterOn: true,
      shopOn: true,
      customExtra: 0,
      welkinOn: false,
      welkinDays: 0,
      welkinRenew: true,
      bpTier: 'none', // 'none' | 'hymn' | 'chorus'
      bpLeftPulls: 8,
      topups: [0, 0, 0, 0, 0, 0],
      doubles: [true, true, true, true, true, true]
    };
  }

  function loadPlan() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultPlan();
      var parsed = JSON.parse(raw);
      return Object.assign(defaultPlan(), parsed || {});
    } catch (_) {
      return defaultPlan();
    }
  }

  function savePlan(plan) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(plan));
    } catch (_) {}
  }

  function computeSummary(plan) {
    var days = plan.preset === 'half' ? 21 : (plan.preset === 'full' ? 42 : (plan.preset === 'double' ? 84 : daysUntil(plan.customDate)));
    var targetDate = plan.preset === 'custom' ? plan.customDate : addDaysStr(days);

    var primos = 0;
    var fates = 0;
    var rmb = 0;

    if (plan.eventOn) {
      var pct = Math.max(0, Math.min(100, Number(plan.eventDonePct) || 0));
      primos += Math.round((Number(plan.eventTotal) || 0) * (1 - pct / 100));
    }
    if (plan.signInOn) {
      fates += Math.max(0, Math.floor(Number(plan.signInFates) || 0));
    }
    if (plan.exploreOn) {
      primos += Math.max(0, Math.floor(Number(plan.explorePrimos) || 0));
    }
    if (plan.livestreamOn) {
      primos += 300;
    }

    var commDays = Math.max(0, days - (plan.todayDone ? 1 : 0));
    if (plan.commOn) {
      primos += commDays * 60;
    }

    var abyssCount = countMonthlyReset(days, 16);
    var firstCount = countMonthlyReset(days, 1);

    if (plan.abyssOn) primos += abyssCount * 800;
    if (plan.theaterOn) primos += firstCount * 800;
    if (plan.shopOn) fates += firstCount * 5;
    primos += Math.max(0, Math.floor(Number(plan.customExtra) || 0));

    if (plan.welkinOn) {
      var wDays = Math.max(0, Math.floor(Number(plan.welkinDays) || 0));
      var activeDays = Math.min(days, wDays);
      if (plan.welkinRenew && days > wDays) {
        var neededRenewals = Math.ceil((days - wDays) / 30);
        rmb += neededRenewals * 30;
        primos += neededRenewals * 300;
        activeDays = days;
      }
      primos += Math.max(0, activeDays - (plan.todayDone && wDays > 0 ? 1 : 0)) * 90;
    }

    if (plan.bpTier !== 'none') {
      rmb += plan.bpTier === 'chorus' ? 128 : 68;
      primos += Math.max(0, Math.floor((Number(plan.bpLeftPulls) || 0) * 160));
    }

    for (var i = 0; i < TOPUP_TIERS.length; i++) {
      var cnt = Math.max(0, Math.floor(Number(plan.topups[i]) || 0));
      if (cnt > 0) {
        var t = TOPUP_TIERS[i];
        rmb += cnt * t.rmb;
        var hasDouble = !!plan.doubles[i];
        if (hasDouble) {
          primos += t.base * 2 + (cnt - 1) * (t.base + (i === 0 ? 0 : Math.round(t.base * 0.1)));
        } else {
          var regularBonus = [0, 30, 110, 260, 600, 1600][i];
          primos += cnt * (t.base + regularBonus);
        }
      }
    }

    var totalPulls = Math.floor((primos + fates * 160) / 160);
    return {
      days: days,
      targetDate: targetDate,
      primos: primos,
      fates: fates,
      rmb: rmb,
      totalPulls: totalPulls,
      abyssCount: abyssCount,
      firstCount: firstCount
    };
  }

  function initPlanModal(dialog, onApply) {
    if (!dialog) return null;
    var plan = loadPlan();
    var currentCopy = root.GenshinI18N.zh;

    function getEl(id) { return dialog.querySelector('#' + id); }

    function syncToDom() {
      var s = computeSummary(plan);
      var c = currentCopy;

      getEl('planPreset').value = plan.preset;
      getEl('planCustomDateWrap').style.display = plan.preset === 'custom' ? 'flex' : 'none';
      getEl('planCustomDate').value = plan.customDate;
      getEl('planDaysBadge').textContent = c.planDaysLeft.replace('{days}', s.days);
      getEl('planTodayDone').checked = !!plan.todayDone;

      getEl('planEventOn').checked = !!plan.eventOn;
      getEl('planEventTotal').value = plan.eventTotal;
      getEl('planEventPct').value = plan.eventDonePct;
      getEl('planSignInOn').checked = !!plan.signInOn;
      getEl('planSignInFates').value = plan.signInFates;
      getEl('planExploreOn').checked = !!plan.exploreOn;
      getEl('planExplorePrimos').value = plan.explorePrimos;
      getEl('planLivestreamOn').checked = !!plan.livestreamOn;

      getEl('planCommOn').checked = !!plan.commOn;
      getEl('planCommVal').textContent = '+' + (Math.max(0, s.days - (plan.todayDone ? 1 : 0)) * 60);
      getEl('planAbyssOn').checked = !!plan.abyssOn;
      getEl('planAbyssVal').textContent = '+' + (s.abyssCount * 800) + ' (' + s.abyssCount + 'x)';
      getEl('planTheaterOn').checked = !!plan.theaterOn;
      getEl('planTheaterVal').textContent = '+' + (s.firstCount * 800) + ' (' + s.firstCount + 'x)';
      getEl('planShopOn').checked = !!plan.shopOn;
      getEl('planShopVal').textContent = '+' + (s.firstCount * 5);
      getEl('planCustomExtra').value = plan.customExtra;

      getEl('planWelkinOn').checked = !!plan.welkinOn;
      getEl('planWelkinDays').value = plan.welkinDays;
      getEl('planWelkinRenew').checked = !!plan.welkinRenew;

      dialog.querySelectorAll('input[name="planBpTier"]').forEach(function (r) {
        r.checked = r.value === plan.bpTier;
      });
      getEl('planBpLeft').value = plan.bpLeftPulls;

      for (var i = 0; i < TOPUP_TIERS.length; i++) {
        getEl('topupCount_' + i).textContent = plan.topups[i];
        getEl('topupDouble_' + i).checked = !!plan.doubles[i];
      }

      getEl('planFooterTotal').textContent = c.planFooterFmt
        .replace('{primos}', s.primos.toLocaleString())
        .replace('{fates}', s.fates)
        .replace('{pulls}', s.totalPulls)
        .replace('{rmb}', s.rmb);
    }

    function readFromDom() {
      plan.preset = getEl('planPreset').value;
      plan.customDate = getEl('planCustomDate').value || addDaysStr(42);
      plan.todayDone = getEl('planTodayDone').checked;
      plan.eventOn = getEl('planEventOn').checked;
      plan.eventTotal = Math.max(0, Number(getEl('planEventTotal').value) || 0);
      plan.eventDonePct = Math.max(0, Math.min(100, Number(getEl('planEventPct').value) || 0));
      plan.signInOn = getEl('planSignInOn').checked;
      plan.signInFates = Math.max(0, Number(getEl('planSignInFates').value) || 0);
      plan.exploreOn = getEl('planExploreOn').checked;
      plan.explorePrimos = Math.max(0, Number(getEl('planExplorePrimos').value) || 0);
      plan.livestreamOn = getEl('planLivestreamOn').checked;
      plan.commOn = getEl('planCommOn').checked;
      plan.abyssOn = getEl('planAbyssOn').checked;
      plan.theaterOn = getEl('planTheaterOn').checked;
      plan.shopOn = getEl('planShopOn').checked;
      plan.customExtra = Math.max(0, Number(getEl('planCustomExtra').value) || 0);
      plan.welkinOn = getEl('planWelkinOn').checked;
      plan.welkinDays = Math.max(0, Number(getEl('planWelkinDays').value) || 0);
      plan.welkinRenew = getEl('planWelkinRenew').checked;
      var checkedBp = dialog.querySelector('input[name="planBpTier"]:checked');
      plan.bpTier = checkedBp ? checkedBp.value : 'none';
      plan.bpLeftPulls = Math.max(0, Number(getEl('planBpLeft').value) || 0);
      for (var i = 0; i < TOPUP_TIERS.length; i++) {
        plan.doubles[i] = getEl('topupDouble_' + i).checked;
      }
      savePlan(plan);
      syncToDom();
    }

    // Bind events
    dialog.addEventListener('input', readFromDom);
    dialog.addEventListener('change', readFromDom);

    dialog.querySelectorAll('[data-topup-step]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = Number(btn.getAttribute('data-topup-idx'));
        var delta = Number(btn.getAttribute('data-topup-step'));
        plan.topups[idx] = Math.max(0, Math.min(99, (plan.topups[idx] || 0) + delta));
        savePlan(plan);
        syncToDom();
      });
    });

    getEl('planCloseBtn').addEventListener('click', function () { dialog.close(); });
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) dialog.close();
    });

    getEl('planApplyBtn').addEventListener('click', function () {
      savePlan(plan);
      var s = computeSummary(plan);
      if (onApply) onApply(s);
      dialog.close();
    });

    syncToDom();

    return {
      open: function (copy) {
        if (copy) currentCopy = copy;
        syncToDom();
        dialog.showModal();
      },
      setCopy: function (copy) {
        currentCopy = copy;
        syncToDom();
      },
      getSummary: function () { return computeSummary(plan); }
    };
  }

  root.GenshinPlan = { init: initPlanModal };
})(typeof window !== 'undefined' ? window : this);
