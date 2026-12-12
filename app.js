(function (root) {
  'use strict';

  var STORAGE_KEY = 'genshin_wish_calc_state_v1';
  var Engine = root.GenshinEngine;
  var I18N = root.GenshinI18N;

  function defaultState() {
    return {
      lang: 'zh',
      primos: 16000,
      fates: 20,
      planOn: false,
      futurePrimos: 0,
      futureFates: 0,
      futureDays: 42,
      futureDate: '',
      futureRmb: 0,
      recycle: false,

      charPity: 0,
      charGuarantee: false,
      crCounter: 'stationary',
      crBase: 1,
      crLossStreak: 0,
      crWinStreak: 0,
      charTarget: 1,

      weaponMode: 'single',
      weaponPity: 0,
      weaponGuarantee: false,
      weaponFate: false,
      weaponTarget: 1,
      weaponTargetA: 1,
      weaponTargetB: 1,
      dualStrategy: 'optimal',

      order: 'interleave',
      model: 'community',

      refTab: 'comp',
      refCompM: 0,
      refCharCr: 'stationary'
    };
  }

  function loadState() {
    var st = defaultState();
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved) Object.assign(st, JSON.parse(saved));
    } catch (_) {}

    // URL query parameters override saved state
    var q = new URLSearchParams(root.location.search);
    if (q.has('lang')) st.lang = q.get('lang') === 'en' ? 'en' : 'zh';
    if (q.has('p')) st.primos = Math.max(0, Number(q.get('p')) || 0);
    if (q.has('f')) st.fates = Math.max(0, Number(q.get('f')) || 0);
    if (q.has('cp')) st.charPity = Math.max(0, Math.min(89, Number(q.get('cp')) || 0));
    if (q.has('cg')) st.charGuarantee = q.get('cg') === '1';
    if (q.has('cr')) {
      var crv = q.get('cr');
      st.crCounter = ['0', '1', '2', '3'].indexOf(crv) >= 0 ? Number(crv) : 'stationary';
    }
    if (q.has('ct')) st.charTarget = Math.max(0, Math.min(14, Number(q.get('ct')) || 0));
    if (q.has('wm')) st.weaponMode = q.get('wm') === 'dual' ? 'dual' : 'single';
    if (q.has('wp')) st.weaponPity = Math.max(0, Math.min(79, Number(q.get('wp')) || 0));
    if (q.has('wg')) st.weaponGuarantee = q.get('wg') === '1';
    if (q.has('wf')) st.weaponFate = q.get('wf') === '1';
    if (q.has('wt')) st.weaponTarget = Math.max(0, Math.min(10, Number(q.get('wt')) || 0));
    if (q.has('wa')) st.weaponTargetA = Math.max(0, Math.min(5, Number(q.get('wa')) || 0));
    if (q.has('wb')) st.weaponTargetB = Math.max(0, Math.min(5, Number(q.get('wb')) || 0));
    if (q.has('ds')) st.dualStrategy = q.get('ds') === 'conventional' ? 'conventional' : 'optimal';
    if (q.has('rc')) st.recycle = q.get('rc') === '1';
    if (q.has('ord')) {
      var ov = q.get('ord');
      if (['interleave', 'char_first', 'weapon_first'].indexOf(ov) >= 0) st.order = ov;
    }
    if (q.has('mod')) st.model = q.get('mod') === 'official' ? 'official' : 'community';

    return st;
  }

  function saveState(st) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(st));
    } catch (_) {}
  }

  function buildShareUrl(st) {
    var base = root.location.href.split(/[?#]/)[0];
    var q = new URLSearchParams();
    q.set('p', st.primos);
    q.set('f', st.fates);
    q.set('cp', st.charPity);
    q.set('cg', st.charGuarantee ? '1' : '0');
    q.set('cr', st.crCounter);
    q.set('ct', st.charTarget);
    q.set('wm', st.weaponMode);
    q.set('wp', st.weaponPity);
    q.set('wg', st.weaponGuarantee ? '1' : '0');
    q.set('wf', st.weaponFate ? '1' : '0');
    if (st.weaponMode === 'dual') {
      q.set('wa', st.weaponTargetA);
      q.set('wb', st.weaponTargetB);
      q.set('ds', st.dualStrategy);
    } else {
      q.set('wt', st.weaponTarget);
    }
    q.set('rc', st.recycle ? '1' : '0');
    q.set('ord', st.order);
    q.set('mod', st.model);
    if (st.lang === 'en') q.set('lang', 'en');
    return base + '?' + q.toString();
  }

  var state = loadState();
  var lastResult = null;
  var prevHeadlinePct = null;
  var shownPct = null;
  var tweenRaf = null;
  var deltaTimer;
  var resetArmed = false;
  var resetTimer = null;
  var cdfTableOpen = false;
  var refTablesCache = {};
  var lastRefRenderKey = '';
  var inputRafId = null;

  function $(id) { return document.getElementById(id); }
  function getCopy() { return I18N[state.lang] || I18N.zh; }

  // Web Worker setup on http(s): with automatic fallback to synchronous GenshinEngine on file: or MIME issues
  var worker = null;
  var reqSeq = 0;
  var pendingCb = null;
  var pendingInput = null;
  if (typeof Worker !== 'undefined' && /^https?:$/i.test(root.location.protocol)) {
    try {
      worker = new Worker('./worker.js');
      worker.onmessage = function (e) {
        var msg = e.data || {};
        if (!msg.ok) {
          worker = null;
          if (msg.id === reqSeq && pendingCb && pendingInput) {
            var cbFail = pendingCb;
            var inpFail = pendingInput;
            pendingCb = null;
            cbFail(Engine.calculate(inpFail));
          }
          return;
        }
        if (msg.id === reqSeq && pendingCb) {
          var cbOk = pendingCb;
          pendingCb = null;
          cbOk(msg.result);
        }
      };
      worker.onerror = function () {
        worker = null;
        if (pendingCb && pendingInput) {
          var cbErr = pendingCb;
          var inpErr = pendingInput;
          pendingCb = null;
          cbErr(Engine.calculate(inpErr));
        }
      };
    } catch (_) {
      worker = null;
    }
  }

  function computeAsync(inp, cb, forceSync) {
    reqSeq++;
    var myId = reqSeq;
    if (worker && !forceSync) {
      pendingCb = cb;
      pendingInput = inp;
      worker.postMessage({ id: myId, input: inp });
    } else {
      pendingCb = null;
      pendingInput = null;
      cb(Engine.calculate(inp));
    }
  }

  // Init sub-modules
  root.GenshinBackdrop.init($('twinkles'));
  var wall = root.GenshinWall.create($('wishWallCanvas'));

  var planCtrl = root.GenshinPlan.init($('planDialog'), function (summary) {
    state.planOn = true;
    state.futurePrimos = summary.primos;
    state.futureFates = summary.fates;
    state.futureDays = summary.days;
    state.futureDate = summary.targetDate;
    state.futureRmb = summary.rmb;
    saveState(state);
    syncFormFromState();
    recalculate(true);
  });

  // Sync initial plan summary if planOn is already enabled
  if (state.planOn && state.futurePrimos === 0 && state.futureFates === 0) {
    var initSum = planCtrl.getSummary();
    state.futurePrimos = initSum.primos;
    state.futureFates = initSum.fates;
    state.futureDays = initSum.days;
    state.futureDate = initSum.targetDate;
    state.futureRmb = initSum.rmb;
  }

  var dialogCtrl = root.GenshinDialogs.init({
    favDialog: $('favDialog'),
    shareDialog: $('shareDialog'),
    getCopy: getCopy,
    getSnapshot: function () {
      var res = lastResult || Engine.calculate(state);
      var c = getCopy();
      var charDesc = state.charTarget > 0 ? c.constTag(state.charTarget) : '';
      var wepDesc = state.weaponMode === 'dual'
        ? (state.weaponTargetA + '+' + state.weaponTargetB + (state.lang === 'en' ? ' Dual UP' : ' 双UP'))
        : (state.weaponTarget > 0 ? c.refineTag(state.weaponTarget) : '');
      var targetLine = [charDesc, wepDesc].filter(Boolean).join(' + ') || c.verdictAllZero;
      return {
        allProb: res.summary.allProb,
        pS: res.summary.pS,
        pA: res.summary.pA,
        pB: res.summary.pB,
        targetLine: targetLine,
        budgetLine: c.budgetSummary.replace('{raw}', res.budget.rawPulls).replace('{primos}', res.budget.totalEquivPrimos.toLocaleString()),
        milestones: res.milestones,
        shareUrl: buildShareUrl(state)
      };
    }
  });

  // Apply i18n static text
  function applyI18n() {
    var c = getCopy();
    document.documentElement.lang = state.lang === 'en' ? 'en' : 'zh-CN';
    $('langText').textContent = c.langBtn;
    document.title = c.title + ' · 5.0+';
    $('uiCrGuide').textContent = c.crGuideToggle;
    ['meanCaption', 'limitCaption', 'aboutCaption', 'backTop'].forEach(function (id) {
      $(id).textContent = c[id];
    });
    $('jumpBtn').textContent = $('jumpBtn').dataset.scroll === 'analysis' ? c.jumpAnalysis : c.jumpConfig;
    document.querySelectorAll('[data-step-target]').forEach(function (button) {
      var input = $(button.dataset.stepTarget);
      var plus = Number(button.dataset.step) > 0;
      var verb = state.lang === 'en' ? (plus ? 'Add ' : 'Subtract ') : (plus ? '增加' : '减少');
      button.setAttribute('aria-label', verb + input.labels[0].textContent.trim());
    });
    $('uiTitle').textContent = c.title;
    $('uiVersionBadge').textContent = c.versionBadge;
    $('uiFavBtnText').textContent = c.favBtn;
    $('uiShareBtnText').textContent = c.shareBtn;
    $('uiBackLabel').textContent = c.backLabel;

    $('uiSec01Title').textContent = c.sec01Title;
    $('uiPrimosLabel').textContent = c.primosLabel;
    $('uiFatesLabel').textContent = c.fatesLabel;
    $('uiPlanLabel').textContent = c.planLabel;
    $('uiRecycleLabel').textContent = c.recycleLabel;

    $('uiSec02Title').textContent = c.sec02Title;
    $('uiSec02Meta').textContent = c.sec02Meta;
    $('uiCharPityLabel').textContent = c.pityLabel;
    $('uiCharPityUnit').textContent = c.unitPull;
    $('uiCharGuaranteeLabel').textContent = c.charGuaranteeLabel;
    $('uiCrLabel').textContent = c.crLabel;
    $('uiCrOptStat').textContent = c.crOptions.stationary;
    $('uiCrHelperTitle').textContent = c.crHelperTitle;
    $('uiCrBaseLabel').textContent = c.crBaseLabel;
    $('uiCrBase1').textContent = c.crBase1;
    $('uiCrBase0').textContent = c.crBase0;
    $('uiCrLossLabel').textContent = c.crLossLabel;
    $('uiCrWinLabel').textContent = c.crWinLabel;
    $('uiCrRuleNote').innerHTML = c.crRuleNote;
    $('uiCharTargetLabel').textContent = c.charTargetLabel;

    $('uiSec03Title').textContent = c.sec03Title;
    $('uiSec03Meta').textContent = c.sec03Meta;
    $('uiWeaponModeLabel').textContent = c.weaponModeLabel;
    $('uiWepModeSingle').textContent = c.weaponModeSingle;
    $('uiWepModeDual').textContent = c.weaponModeDual;
    $('uiWepPityLabel').textContent = c.pityLabel;
    $('uiWepPityUnit').textContent = c.unitPull;
    $('uiWepGuaranteeLabel').textContent = c.weaponGuaranteeLabel;
    $('uiWepFateLabel').textContent = c.weaponFateLabel;
    $('uiWepTargetLabel').textContent = c.weaponTargetLabel;
    $('uiWepTargetALabel').textContent = c.weaponTargetALabel;
    $('uiWepTargetBLabel').textContent = c.weaponTargetBLabel;
    $('uiDualStrategyLabel').textContent = c.dualStrategyLabel;
    $('uiDualOptLabel').textContent = c.dualOpt;
    $('uiDualConvLabel').textContent = c.dualConv;

    $('uiSec04Title').textContent = c.sec04Title;
    $('uiOrderLabel').textContent = c.orderLabel;
    $('uiOrderInterleave').textContent = c.orderInterleave;
    $('uiOrderChar').textContent = c.orderChar;
    $('uiOrderWeapon').textContent = c.orderWeapon;
    $('uiModelLabel').textContent = c.modelLabel;
    $('uiModelComm').textContent = c.modelCommunity;
    $('uiModelOff').textContent = c.modelOfficial;
    if (!resetArmed) $('resetAllBtn').textContent = c.resetBtn;

    $('uiHeroTitle').textContent = c.heroTitle;
    $('uiLegendS').textContent = c.legendS;
    $('uiLegendA').textContent = c.legendA;
    $('uiLegendB').textContent = c.legendB;
    $('uiWallTitle').textContent = c.wallTitle;
    $('wallSortBtn').textContent = wall.isSorted() ? c.unsort : c.wallSort;
    $('wallReplayBtn').textContent = c.wallReplay;
    $('uiWallNote').textContent = c.wallNote;

    $('uiKpiCharLabel').textContent = c.kpiChar;
    $('uiKpiWepLabel').textContent = c.kpiWeapon;

    $('uiCdfTitle').textContent = c.cdfTitle;
    $('uiCdfDesc').textContent = c.cdfDesc;
    $('tableBtnLabel').textContent = cdfTableOpen ? c.cdfToggleHide : c.cdfToggleShow;
    $('uiCdfColPulls').textContent = c.cdfColPulls;
    $('uiCdfColPrimos').textContent = c.cdfColPrimos;
    $('uiCdfColProb').textContent = c.cdfColProb;

    $('uiMileTitle').textContent = c.mileTitle;
    $('uiMileDesc').textContent = c.mileDesc;
    $('uiRemTitle').textContent = c.remTitle;
    $('uiRemDesc').textContent = c.remDesc;
    $('uiHeatTitle').textContent = c.heatTitle;
    $('uiHeatLegendZero').textContent = c.heatLegendZero;

    $('uiRefTitle').textContent = c.refTitle;
    $('uiRefDesc').textContent = c.refDesc;
    $('uiRefApplyHint').textContent = c.refApplyHint;
    $('uiRefTabComp').textContent = c.refTabComp;
    $('uiRefTabChar').textContent = c.refTabChar;
    $('uiRefTabWep').textContent = c.refTabWep;

    $('uiMinibarLabel').textContent = c.minibarLabel;
    $('uiFooter').innerHTML = c.footerHtml.map(function (p) { return '<p>' + p + '</p>'; }).join('');

    // Modals
    $('uiFavTitle').textContent = c.favTitle;
    $('uiFavDesc').textContent = c.favDesc;
    $('favCopyUrlBtn').textContent = c.favCopy;
    $('uiShareTitle').textContent = c.shareTitle;
    $('uiShareCardType').textContent = c.shareCardType;
    $('uiShareWithLink').textContent = c.shareWithLink;
    $('uiShareClean').textContent = c.shareClean;
    $('shareSaveBtn').textContent = c.shareSaveImg;
    $('shareCopyImgBtn').textContent = c.shareCopyImg;
    $('shareCopyLinkBtn').textContent = c.shareCopyLink;
    $('uiShareHint').textContent = root.location.protocol === 'file:' ? c.localHint : c.shareHint;

    $('uiPlanTitle').textContent = c.planTitle;
    $('uiPlanTargetLabel').textContent = c.planTargetLabel;
    $('uiPlanPresetHalf').textContent = c.planPresetHalf;
    $('uiPlanPresetFull').textContent = c.planPresetFull;
    $('uiPlanPresetDouble').textContent = c.planPresetDouble;
    $('uiPlanPresetCustom').textContent = c.planPresetCustom;
    $('uiPlanDailyDone').textContent = c.planDailyDone;
    $('uiPlanCatEvents').textContent = c.planCatEvents;
    $('uiPlanVerEventName').textContent = c.planVerEventName;
    $('uiPlanVerEventPct').textContent = c.planVerEventPct;
    $('uiPlanSignInName').textContent = c.planSignInName;
    $('uiPlanExploreName').textContent = c.planExploreName;
    $('uiPlanLivestreamName').textContent = c.planLivestreamName;
    $('uiPlanCatDaily').textContent = c.planCatDaily;
    $('uiPlanCommName').textContent = c.planCommName;
    $('uiPlanAbyssName').textContent = c.planAbyssName;
    $('uiPlanTheaterName').textContent = c.planTheaterName;
    $('uiPlanShopName').textContent = c.planShopName;
    $('uiPlanCustomName').textContent = c.planCustomName;
    $('uiPlanCatPaid').textContent = c.planCatPaid;
    $('uiPlanWelkinName').textContent = c.planWelkinName;
    $('uiPlanWelkinDays').textContent = c.planWelkinDays;
    $('uiPlanWelkinRenew').textContent = c.planWelkinRenew;
    $('uiPlanBpName').textContent = c.planBpName;
    $('uiPlanBpNone').textContent = c.planBpNone;
    $('uiPlanBpHymn').textContent = c.planBpHymn;
    $('uiPlanBpChorus').textContent = c.planBpChorus;
    $('uiPlanBpLeft').textContent = c.planBpLeft;
    $('uiPlanTopupTitle').textContent = c.planTopupTitle;
    $('planApplyBtn').textContent = c.planApplyBtn;
    document.querySelectorAll('.ui-double-lbl').forEach(function (el) { el.textContent = c.planDoubleLabel; });
    planCtrl.setCopy(c);
  }

  function syncFormFromState() {
    $('primosInput').value = state.primos;
    $('fatesInput').value = state.fates;
    $('planOnInput').checked = !!state.planOn;
    $('recycleInput').checked = !!state.recycle;

    $('charPityInput').value = state.charPity;
    $('charPityRange').value = state.charPity;
    $('charGuaranteeInput').checked = !!state.charGuarantee;
    document.querySelectorAll('input[name="crCounter"]').forEach(function (r) {
      r.checked = String(r.value) === String(state.crCounter);
    });
    document.querySelectorAll('input[name="crBase"]').forEach(function (r) {
      r.checked = Number(r.value) === Number(state.crBase);
    });
    if ($('crLossStreakInput')) $('crLossStreakInput').value = state.crLossStreak;
    if ($('crWinStreakInput')) $('crWinStreakInput').value = state.crWinStreak;
    $('charTargetInput').value = state.charTarget;

    document.querySelectorAll('input[name="weaponMode"]').forEach(function (r) {
      r.checked = r.value === state.weaponMode;
    });
    $('weaponSingleBlock').style.display = state.weaponMode === 'single' ? 'block' : 'none';
    $('weaponDualBlock').style.display = state.weaponMode === 'dual' ? 'block' : 'none';

    $('weaponPityInput').value = state.weaponPity;
    $('weaponPityRange').value = state.weaponPity;
    $('weaponGuaranteeInput').checked = !!state.weaponGuarantee;
    $('weaponFateInput').checked = !!state.weaponFate;
    $('weaponTargetInput').value = state.weaponTarget;
    $('weaponTargetAInput').value = state.weaponTargetA;
    $('weaponTargetBInput').value = state.weaponTargetB;
    document.querySelectorAll('input[name="dualStrategy"]').forEach(function (r) {
      r.checked = r.value === state.dualStrategy;
    });

    document.querySelectorAll('input[name="order"]').forEach(function (r) {
      r.checked = r.value === state.order;
    });
    document.querySelectorAll('input[name="model"]').forEach(function (r) {
      r.checked = r.value === state.model;
    });
  }

  function readStateFromForm() {
    state.primos = Math.max(0, Math.min(10000000, Math.floor(Number($('primosInput').value) || 0)));
    state.fates = Math.max(0, Math.min(100000, Math.floor(Number($('fatesInput').value) || 0)));
    state.planOn = $('planOnInput').checked;
    if (state.planOn) {
      var ps = planCtrl.getSummary();
      state.futurePrimos = ps.primos;
      state.futureFates = ps.fates;
      state.futureDays = ps.days;
      state.futureDate = ps.targetDate;
      state.futureRmb = ps.rmb;
    }
    state.recycle = $('recycleInput').checked;

    state.charPity = Math.max(0, Math.min(89, Math.floor(Number($('charPityInput').value) || 0)));
    $('charPityRange').value = state.charPity;
    state.charGuarantee = $('charGuaranteeInput').checked;
    var crChecked = document.querySelector('input[name="crCounter"]:checked');
    state.crCounter = crChecked ? (crChecked.value === 'stationary' ? 'stationary' : Number(crChecked.value)) : 'stationary';
    var crBaseChecked = document.querySelector('input[name="crBase"]:checked');
    state.crBase = crBaseChecked ? Number(crBaseChecked.value) : 1;
    if ($('crLossStreakInput')) state.crLossStreak = Math.max(0, Math.min(3, Math.floor(Number($('crLossStreakInput').value) || 0)));
    if ($('crWinStreakInput')) state.crWinStreak = Math.max(0, Math.min(3, Math.floor(Number($('crWinStreakInput').value) || 0)));
    state.charTarget = Math.max(0, Math.min(14, Math.floor(Number($('charTargetInput').value) || 0)));

    var wmChecked = document.querySelector('input[name="weaponMode"]:checked');
    state.weaponMode = wmChecked ? wmChecked.value : 'single';
    $('weaponSingleBlock').style.display = state.weaponMode === 'single' ? 'block' : 'none';
    $('weaponDualBlock').style.display = state.weaponMode === 'dual' ? 'block' : 'none';

    state.weaponPity = Math.max(0, Math.min(79, Math.floor(Number($('weaponPityInput').value) || 0)));
    $('weaponPityRange').value = state.weaponPity;
    state.weaponGuarantee = $('weaponGuaranteeInput').checked;
    state.weaponFate = $('weaponFateInput').checked;
    state.weaponTarget = Math.max(0, Math.min(10, Math.floor(Number($('weaponTargetInput').value) || 0)));
    state.weaponTargetA = Math.max(0, Math.min(5, Math.floor(Number($('weaponTargetAInput').value) || 0)));
    state.weaponTargetB = Math.max(0, Math.min(5, Math.floor(Number($('weaponTargetBInput').value) || 0)));
    var dsChecked = document.querySelector('input[name="dualStrategy"]:checked');
    state.dualStrategy = dsChecked ? dsChecked.value : 'optimal';

    var ordChecked = document.querySelector('input[name="order"]:checked');
    state.order = ordChecked ? ordChecked.value : 'interleave';
    var modChecked = document.querySelector('input[name="model"]:checked');
    state.model = modChecked ? modChecked.value : 'community';

    saveState(state);
    // Clean URL params once user edits interactively
    if (root.location.search && root.history && root.history.replaceState) {
      root.history.replaceState(null, '', root.location.pathname);
    }
  }

  function updateStaticHints(res) {
    var c = getCopy();

    // Sync topbar Genshin Resource HUD capsules
    if ($('hudPrimosVal')) {
      $('hudPrimosVal').textContent = (state.primos + (state.planOn ? state.futurePrimos : 0)).toLocaleString();
    }
    if ($('hudFatesVal')) {
      $('hudFatesVal').textContent = (state.fates + (state.planOn ? state.futureFates : 0)).toLocaleString();
    }

    $('uiPlanHint').hidden = !state.planOn;
    $('uiRecycleHint').hidden = !state.recycle;
    $('uiRecycleLabel').title = c.recycleOffHint;
    $('openPlanModalBtn').title = c.planOffHint;
    ['charPityRange', 'weaponPityRange'].forEach(function (id) {
      var el = $(id);
      el.style.setProperty('--progress', (100 * el.value / el.max) + '%');
    });

    // Plan hint
    if (state.planOn) {
      var spentPart = state.futureRmb > 0 ? c.planSpentPart.replace('{rmb}', state.futureRmb) : '';
      var pullsEst = Math.floor((state.futurePrimos + state.futureFates * 160) / 160);
      $('uiPlanHint').textContent = c.planOnHint
        .replace('{date}', state.futureDate || '—')
        .replace('{days}', state.futureDays)
        .replace('{primos}', state.futurePrimos.toLocaleString())
        .replace('{fates}', state.futureFates)
        .replace('{pulls}', pullsEst)
        .replace('{spentPart}', spentPart);
      $('openPlanModalBtn').textContent = c.planBtnEdit;
    } else {
      $('uiPlanHint').textContent = c.planOffHint + ' ';
      $('openPlanModalBtn').textContent = c.planBtnOpen;
    }

    // Recycle hint
    if (state.recycle) {
      $('uiRecycleHint').textContent = c.recycleOnHint.replace('{rate}', res.budget.rebateRate.toFixed(4));
    } else {
      $('uiRecycleHint').textContent = c.recycleOffHint;
    }

    $('uiBudgetSummary').innerHTML = c.budgetSummary
      .replace('{raw}', '<strong>' + res.budget.rawPulls + '</strong>')
      .replace('{primos}', '<strong>' + res.budget.totalEquivPrimos.toLocaleString() + '</strong>');
    if (res.budget.leftoverPrimos > 0) {
      $('uiBudgetLeftover').textContent = c.budgetLeftover
        .replace('{rem}', res.budget.leftoverPrimos)
        .replace('{need}', 160 - res.budget.leftoverPrimos);
      $('uiBudgetLeftover').style.display = 'block';
    } else {
      $('uiBudgetLeftover').style.display = 'none';
    }

    // Character pity & CR counter
    var charNextRate = (Engine.getNextPullRate('char', state.charPity, state.model) * 100).toFixed(2);
    var charSoft = (state.model === 'community' && state.charPity >= 73) ? c.softPityTag : '';
    $('uiCharRateInfo').innerHTML = c.charRateInfo
      .replace('{rate}', '<strong>' + charNextRate + '</strong>')
      .replace('{left}', '<strong>' + (90 - state.charPity) + '</strong>') + charSoft;

    $('uiCrDesc').textContent = c.crDesc[String(state.crCounter)];
    $('uiCrDescBox').classList.toggle('is-radiance', String(state.crCounter) === '3');
    if ($('uiCrHelperResult')) {
      var L = state.crLossStreak || 0;
      var W = state.crWinStreak || 0;
      var base = state.crBase === 0 ? 0 : 1;
      var inf = Math.max(0, Math.min(3, base + L - W));
      var resEl = $('uiCrHelperResult');
      if (state.lang === 'en') {
        if (L >= 3) {
          resEl.textContent = 'Inferred Counter = 3 (100% certain after 3+ consecutive 50/50 losses — next 50/50 guarantees Capturing Radiance!)';
        } else if (W >= 2) {
          resEl.textContent = 'Inferred Counter = 0 (100% certain after 2+ consecutive 50/50 wins).';
        } else if (L === 2) {
          resEl.textContent = base === 1
            ? 'Inferred Counter = 3 (if you started at 1/post-Radiance; if you previously dropped to 0, it is 2).'
            : 'Inferred Counter = 2 (from base 0; if you actually started at 1, it is already 3!).';
        } else if (L === 1) {
          resEl.textContent = 'Inferred Counter = ' + inf + ' (base ' + base + ' + 1 loss; higher if counter was already above ' + base + ').';
        } else if (W === 1) {
          resEl.textContent = 'Inferred Counter = ' + inf + ' (base ' + base + ' - 1 win; 1 if counter was 2 right before).';
        } else if (state.crCounter === 'stationary') {
          resEl.textContent = 'Currently using Stationary reference. Adjust consecutive 50/50 losses or wins above to auto-infer.';
        } else {
          resEl.textContent = 'Counter set to ' + state.crCounter + '.';
        }
      } else {
        if (L >= 3) {
          resEl.textContent = '推算结果：计数器 = 3（连歪 ' + L + ' 次小保底必满 3 层，下次小保底 100% 触发捕获明光！）';
        } else if (W >= 2) {
          resEl.textContent = '推算结果：计数器 = 0（连续 ' + W + ' 次小保底不歪必已清零，与此前状态无关）';
        } else if (L === 2) {
          resEl.textContent = base === 1
            ? '推算结果：计数器 = 3（若此前为 1 或出过明光，现已满 3 必出；若此前曾压到 0，则为 2）'
            : '推算结果：计数器 = 2（按起点 0 算；若连歪前处于初始态 1，则实际已达 3 必出明光）';
        } else if (L === 1) {
          resEl.textContent = '推算结果：计数器 = ' + inf + '（按起点 ' + base + ' + 1 = ' + inf + '；若此前计数已更高则对应顺延）';
        } else if (W === 1) {
          resEl.textContent = '推算结果：计数器 = ' + inf + '（按起点 ' + base + ' − 1 = ' + inf + '；若此前曾连歪到 2 则降为 1）';
        } else if (state.crCounter === 'stationary') {
          resEl.textContent = '当前使用「平稳分布」参考；若记得近期小保底记录，调整上方连歪 / 连不歪次数即可自动判定。';
        } else {
          resEl.textContent = '当前计数器已设为 ' + state.crCounter + '（如无连歪/连不歪记录，可在上方切换「平稳」）。';
        }
      }
    }
    $('uiCharConstTag').textContent = c.constTag(state.charTarget);

    // Weapon pity & Dual advice
    var wepNextRate = (Engine.getNextPullRate('weapon', state.weaponPity, state.model) * 100).toFixed(2);
    var wepSoft = (state.model === 'community' && state.weaponPity >= 62) ? c.softPityTag : '';
    $('uiWepRateInfo').innerHTML = c.weaponRateInfo
      .replace('{rate}', '<strong>' + wepNextRate + '</strong>')
      .replace('{left}', '<strong>' + (80 - state.weaponPity) + '</strong>') + wepSoft;

    $('uiWepRefineTag').textContent = c.refineTag(state.weaponTarget);

    if (state.weaponMode === 'dual') {
      var box = $('uiDualAdviceBox');
      if (state.weaponTargetA === 0 && state.weaponTargetB === 0) {
        box.textContent = c.verdictAllZero;
      } else {
        var advice = res.dualComparison && res.dualComparison.advice;
        var advTxt = '';
        if (advice) {
          var wName = advice.chart === 0 ? 'A' : 'B';
          if (advice.action === 'cancel_rechart') {
            advTxt = state.lang === 'en'
              ? 'Optimal action NOW: Cancel current chart & re-chart ' + wName + ' (clears 1 Fate Point while keeping UP guarantee!).'
              : '当前最优操作：立即「取消定轨」并重新定轨武器 ' + wName + '（清零命定值但保留 UP 大保底，期望更省）！';
          } else if (advice.action === 'keep') {
            advTxt = state.lang === 'en'
              ? 'Optimal action NOW: Keep current Fate Point and finish charted weapon.'
              : '当前最优操作：保留当前命定值，直接抽完已定轨武器即可。';
          } else {
            advTxt = state.lang === 'en'
              ? 'Optimal action NOW: Chart weapon ' + wName + '. If standard 5★ drops first, cancel & re-chart ' + wName + '.'
              : '当前最优操作：先定轨武器 ' + wName + '；若第一金歪了常驻武器，立即取消并重定轨 ' + wName + '。';
          }
        }
        var saveTxt = res.dualComparison
          ? c.dualSaveFmt
              .replace('{save}', res.dualComparison.savedPulls.toFixed(2))
              .replace('{opt}', res.dualComparison.optimalExp.toFixed(1))
              .replace('{conv}', res.dualComparison.conventionalExp.toFixed(1))
          : '';
        box.innerHTML = '<strong>' + c.dualTipTitle + '</strong><br>' + advTxt + (saveTxt ? '<br>' + saveTxt : '');
      }
    }

    // Strategy hints
    var ordMap = { interleave: c.orderHintInterleave, char_first: c.orderHintChar, weapon_first: c.orderHintWeapon };
    $('uiOrderHint').textContent = ordMap[state.order];
    $('uiModelHint').textContent = state.model === 'official' ? c.modelHintOff : c.modelHintComm;
  }

  function animateHeroPct(targetPct, isFirst, prevPct) {
    var el = $('uiHeroPct');
    var deltaEl = $('uiDeltaBadge');
    el.classList.toggle('is-radiance', targetPct >= 90);
    if ($('heroCardSection')) {
      $('heroCardSection').classList.toggle('is-radiance-card', targetPct >= 90);
    }

    if (prevPct !== null && Math.abs(targetPct - prevPct) >= 0.05) {
      var diff = targetPct - prevPct;
      deltaEl.style.display = 'inline-flex';
      clearTimeout(deltaTimer);
      deltaTimer = setTimeout(function () { deltaEl.style.display = 'none'; }, 2500);
      deltaEl.className = 'delta-badge ' + (diff > 0 ? 'up' : 'down');
      deltaEl.textContent = (diff > 0 ? '▲ +' : '▼ ') + diff.toFixed(1);
    } else if (isFirst) {
      deltaEl.style.display = 'none';
    }

    if (tweenRaf) cancelAnimationFrame(tweenRaf);
    if (shownPct === null || isFirst || root.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      shownPct = targetPct;
      el.innerHTML = targetPct.toFixed(1) + '<small>%</small>';
      return;
    }

    var start = shownPct;
    var t0 = performance.now();
    var dur = 260;

    function tick(now) {
      var p = Math.min(1, (now - t0) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      shownPct = start + (targetPct - start) * eased;
      el.innerHTML = shownPct.toFixed(1) + '<small>%</small>';
      if (p < 1) tweenRaf = requestAnimationFrame(tick);
    }
    tweenRaf = requestAnimationFrame(tick);
  }

  function renderHero(res, isFirst) {
    var c = getCopy();
    var pct = res.summary.allProb * 100;
    animateHeroPct(pct, isFirst, prevHeadlinePct);
    prevHeadlinePct = pct;

    var cashback = res.budget.rebateRate > 0;
    var unit = '<small> ' + c.unitPull + '</small>';
    $('budgetCaption').textContent = cashback ? c.heroRecycleSub : c.heroBudgetFmt;
    $('totalPulls').innerHTML = (cashback ? res.budget.effPullsExact.toFixed(1) : res.budget.rawPulls) + unit;
    $('meanPulls').innerHTML = res.summary.expectedPulls.toFixed(1) + unit;
    $('limitPulls').innerHTML = res.summary.worstCase + unit;

    var vBox = $('uiVerdictBox');
    var totalTargets = res.input.charTarget + res.input.weaponTargetTotal;
    var m90 = res.milestones[2]; // 90%
    if (totalTargets === 0) {
      vBox.textContent = c.verdictAllZero;
    } else if (res.budget.effPullsExact >= res.summary.worstCase) {
      var sparePrimos = Math.max(0, Math.round((res.budget.effPullsExact - res.summary.expectedPulls) * (1 - res.budget.rebateRate) * 160));
      vBox.innerHTML = c.verdictSure
        .replace('{worst}', '<strong>' + res.summary.worstCase + '</strong>')
        .replace('{spare}', '<strong>' + sparePrimos.toLocaleString() + '</strong>');
    } else if (m90.met) {
      vBox.innerHTML = c.verdictOver90
        .replace('{p90}', '<strong>' + m90.pulls + '</strong>')
        .replace('{surplus}', '<strong>' + m90.surplusPulls + '</strong>');
    } else {
      vBox.innerHTML = c.verdictNeed90
        .replace('{diff}', '<strong>' + m90.diffPulls + '</strong>')
        .replace('{primos}', '<strong>' + m90.extraPrimos.toLocaleString() + '</strong>');
    }

    var recLine = $('uiRecycleResultLine');
    if (res.budget.rebateRate > 0 && totalTargets > 0) {
      recLine.style.display = 'block';
      recLine.textContent = c.recycleLine
        .replace('{rate}', res.budget.rebateRate.toFixed(4))
        .replace('{raw}', res.budget.rawPulls)
        .replace('{extra}', res.budget.extraPullsFromRecycle.toFixed(1))
        .replace('{eff}', res.budget.effPullsExact.toFixed(1))
        .replace('{extraPrimos}', Math.round(res.budget.extraPullsFromRecycle * 160).toLocaleString());
    } else {
      recLine.style.display = 'none';
    }

    var pS = res.summary.allProb;
    var pA = res.summary.pA;
    var pB = Math.max(0, 1 - pS - pA);
    $('uiRunsS').textContent = res.summary.tiles[0] + ' ' + c.unitRun;
    $('uiRunsA').textContent = res.summary.tiles[1] + ' ' + c.unitRun;
    $('uiRunsB').textContent = res.summary.tiles[2] + ' ' + c.unitRun;
    $('uiPctS').textContent = (pS * 100).toFixed(2) + '%';
    $('uiPctA').textContent = (pA * 100).toFixed(2) + '%';
    $('uiPctB').textContent = (pB * 100).toFixed(2) + '%';

    wall.update(res.summary.tiles);

    // Update mobile minibar
    $('uiMinibarPct').textContent = pct.toFixed(1) + '%';
    $('minibarSegS').style.width = (pS * 100).toFixed(2) + '%';
    $('minibarSegA').style.width = (pA * 100).toFixed(2) + '%';
    $('minibarSegB').style.width = (pB * 100).toFixed(2) + '%';
  }

  function renderKpis(res) {
    var c = getCopy();
    var cp = res.summary.charPoolProb * 100;
    var wp = res.summary.weaponPoolProb * 100;
    $('uiKpiCharVal').textContent = cp.toFixed(2) + '%';
    $('uiKpiCharBar').style.width = cp.toFixed(2) + '%';
    $('uiKpiWepVal').textContent = wp.toFixed(2) + '%';
    $('uiKpiWepBar').style.width = wp.toFixed(2) + '%';

    $('uiKpiCharSub').textContent = state.charTarget > 0
      ? (c.constTag(state.charTarget) + ' · ' + (state.lang === 'en' ? 'Solo E=' : '单池期望 ') + res.summary.charExpectedPulls.toFixed(1) + (state.lang === 'en' ? ' pulls' : ' 抽'))
      : c.constTag(0);

    var wLabel = state.weaponMode === 'dual'
      ? (state.weaponTargetA + '+' + state.weaponTargetB + (state.lang === 'en' ? ' Dual-UP' : ' 双UP'))
      : c.refineTag(state.weaponTarget);
    $('uiKpiWepSub').textContent = res.input.weaponTargetTotal > 0
      ? (wLabel + ' · ' + (state.lang === 'en' ? 'Solo E=' : '单池期望 ') + res.summary.weaponExpectedPulls.toFixed(1) + (state.lang === 'en' ? ' pulls' : ' 抽'))
      : c.refineTag(0);

    var orderNotes = {
      interleave: c.kpiOrderNoteInterleave,
      char_first: c.kpiOrderNoteChar,
      weapon_first: c.kpiOrderNoteWeapon
    };
    $('uiKpiOrderNote').textContent = (state.charTarget > 0 && res.input.weaponTargetTotal > 0)
      ? orderNotes[state.order]
      : '';
  }

  function renderCdfChart(res) {
    var svg = $('cdfSvg');
    var tooltip = $('cdfTooltip');
    var c = getCopy();

    var maxX = Math.max(1, res.summary.maxPulls);
    var cdf = res.totalCdf;
    var W = Math.max(230, Math.round(svg.getBoundingClientRect().width));
    var H = W < 480 ? 190 : 224;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    tooltip.style.display = 'none';
    var padL = 39, padR = 18, padT = 12, padB = 29;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;

    function xPos(n) { return padL + (n / maxX) * plotW; }
    function yPos(p) { return padT + (1 - p) * plotH; }

    var samples = Math.min(maxX, Math.ceil(plotW));
    var pts = [];
    for (var i = 0; i <= samples; i++) {
      var n = Math.round((i / samples) * maxX);
      var p = n < cdf.length ? cdf[n] : 1;
      pts.push([xPos(n), yPos(p), n, p]);
    }

    var lineD = pts.map(function (pt, idx) {
      return (idx === 0 ? 'M' : 'L') + pt[0].toFixed(1) + ' ' + pt[1].toFixed(1);
    }).join(' ');
    var areaD = lineD + ' L' + xPos(maxX).toFixed(1) + ' ' + yPos(0).toFixed(1) + ' L' + xPos(0).toFixed(1) + ' ' + yPos(0).toFixed(1) + ' Z';

    var html = '<defs><linearGradient id="cdfFillGrad" x2="0" y2="1">' +
      '<stop stop-color="#fed88f" stop-opacity=".39"/><stop offset="1" stop-color="#f4bd61" stop-opacity=".015"/></linearGradient></defs>';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (tick) {
      var yy = yPos(tick);
      html += '<line class="grid-line" x1="' + padL + '" y1="' + yy + '" x2="' + (W - padR) + '" y2="' + yy + '" stroke-dasharray="' + (tick ? '3 5' : 'none') + '"/>';
      html += '<text x="' + (padL - 8) + '" y="' + (yy + 4) + '" text-anchor="end">' + Math.round(tick * 100) + '%</text>';
    });

    var steps = [1, 5, 10, 20, 25, 40, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 1500];
    var xStep = steps.find(function (s) { return s * plotW / maxX >= (W < 520 ? 42 : 68); }) || maxX;
    for (var tx = 0; tx <= maxX; tx += xStep) {
      if (tx > 0 && xPos(maxX) - xPos(tx) < 34) break;
      html += '<text x="' + xPos(tx) + '" y="' + (H - 7) + '" text-anchor="middle">' + tx + '</text>';
    }
    html += '<text x="' + xPos(maxX) + '" y="' + (H - 7) + '" text-anchor="middle">' + maxX + '</text>';
    html += '<path d="' + areaD + '" fill="url(#cdfFillGrad)"/>';
    html += '<path class="cdf-line" d="' + lineD + '" fill="none" stroke="#ffda8e" stroke-width="2.6" stroke-linejoin="round"/>';

    // The two captions stay separate even when both markers coincide.
    var expPulls = Math.min(maxX, res.summary.expectedPulls);
    var budXVal = Math.min(maxX, res.budget.effPullsExact);
    var bx = xPos(budXVal);
    var by = yPos(res.summary.allProb);
    $('chartBudget').textContent = c.cdfBudgetTag.replace('{n}', Math.round(res.budget.effPullsExact));
    $('chartMean').textContent = c.cdfExpTag.replace('{n}', expPulls.toFixed(1));
    function marker(x, color) {
      return '<line x1="' + x + '" y1="' + padT + '" x2="' + x + '" y2="' + yPos(0) + '" stroke="' + color + '" stroke-width="1.4" stroke-dasharray="5 4"/>';
    }
    if (expPulls > 0) html += marker(xPos(expPulls), '#b9a0ff');
    html += marker(bx, '#7cdbff');
    html += '<g transform="translate(' + bx + ',' + by + ')">' +
      '<circle r="10" fill="#fff6c1" opacity=".17"/><path class="point" d="M0-9 2.7-2.7 9 0 2.7 2.7 0 9-2.7 2.7-9 0-2.7-2.7Z" fill="#fff7d9" stroke="#ffcb63"/></g>';
    var labelX = Math.max(padL + 31, Math.min(W - padR - 31, bx));
    var labelY = by < padT + 45 ? by + 17 : by - 41;
    html += '<g transform="translate(' + labelX + ',' + labelY + ')"><rect x="-31" width="62" height="24" rx="5" fill="#ffe1a0"/>' +
      '<text class="budget-tag" y="16.5" text-anchor="middle">' + (res.summary.allProb * 100).toFixed(1) + '%</text></g>';

    // Interactive hover elements
    html += '<line id="cdfHoverLine" x1="0" y1="' + padT + '" x2="0" y2="' + yPos(0) + '" stroke="#ffdc98" stroke-width="1" style="display:none;" />';
    html += '<circle id="cdfHoverDot" cx="0" cy="0" r="4.5" fill="#ffdc98" stroke="#faf7f0" stroke-width="2" style="display:none;" />';
    html += '<rect id="cdfHitRect" x="' + padL + '" y="' + padT + '" width="' + plotW + '" height="' + plotH + '" fill="transparent" style="cursor:crosshair;" />';

    svg.innerHTML = html;

    var hitRect = svg.querySelector('#cdfHitRect');
    var hLine = svg.querySelector('#cdfHoverLine');
    var hDot = svg.querySelector('#cdfHoverDot');
    var cachedRect = null;

    function handleMove(clientX) {
      var rect = cachedRect || (cachedRect = svg.getBoundingClientRect());
      var relX = ((clientX - rect.left) / rect.width) * W;
      var frac = Math.max(0, Math.min(1, (relX - padL) / plotW));
      var n = Math.round(frac * maxX);
      var p = n < cdf.length ? cdf[n] : 1;
      var sx = xPos(n);
      var sy = yPos(p);
      hLine.setAttribute('x1', sx);
      hLine.setAttribute('x2', sx);
      hLine.style.display = 'block';
      hDot.setAttribute('cx', sx);
      hDot.setAttribute('cy', sy);
      hDot.style.display = 'block';

      tooltip.style.display = 'block';
      tooltip.innerHTML = '<strong>' + (p * 100).toFixed(2) + '%</strong> · ' + n + (state.lang === 'en' ? ' pulls' : ' 抽') + ' · ' + (n * 160).toLocaleString() + (state.lang === 'en' ? ' Primos' : ' 原石');
      var half = tooltip.offsetWidth / 2;
      tooltip.style.left = Math.min(W - half, Math.max(half, sx)) + 'px';
      tooltip.style.top = (sy < 65 ? sy + 60 : sy - 14) + 'px';
    }

    hitRect.addEventListener('mouseenter', function () { cachedRect = svg.getBoundingClientRect(); });
    hitRect.addEventListener('touchstart', function (e) { cachedRect = svg.getBoundingClientRect(); handleMove(e.touches[0].clientX); }, { passive: true });
    hitRect.addEventListener('mousemove', function (e) { handleMove(e.clientX); });
    hitRect.addEventListener('touchmove', function (e) {
      if (e.touches && e.touches[0]) handleMove(e.touches[0].clientX);
    }, { passive: true });
    ['mouseleave', 'touchend', 'touchcancel'].forEach(function (eventName) {
      hitRect.addEventListener(eventName, function () {
        cachedRect = null;
        hLine.style.display = 'none';
        hDot.style.display = 'none';
        tooltip.style.display = 'none';
      });
    });

    // Populate collapsible data table (deciles + budget point)
    var rows = [];
    for (var d = 0; d <= 10; d++) {
      var rn = Math.round((d / 10) * maxX);
      var rp = rn < cdf.length ? cdf[rn] : 1;
      rows.push({ n: rn, p: rp, isBudget: false });
    }
    var budInt = Math.round(res.budget.effPullsExact);
    rows.push({ n: budInt, p: res.summary.allProb, isBudget: true });
    rows.sort(function (a, b) { return a.n - b.n || (a.isBudget ? 1 : -1); });

    $('cdfDataTableBody').innerHTML = rows.map(function (r) {
      return '<tr class="' + (r.isBudget ? 'is-budget' : '') + '">' +
        '<td>' + r.n + (r.isBudget ? ' ★' : '') + '</td>' +
        '<td>' + (r.n * 160).toLocaleString() + '</td>' +
        '<td>' + (r.p * 100).toFixed(2) + '%</td>' +
        '</tr>';
    }).join('');
  }

  function renderMilestones(res) {
    var c = getCopy();
    var maxP = Math.max(1, res.summary.maxPulls);
    var budPct = Math.min(100, (res.budget.effPullsExact / maxP) * 100);

    var primoIconSm = '<svg class="gi-icon-sm" aria-hidden="true"><use href="#icon-primogem"/></svg>';
    $('milestonesContainer').innerHTML = res.milestones.map(function (m) {
      var barPct = Math.min(100, (m.pulls / maxP) * 100);
      var sub = m.met
        ? c.mileMet.replace('{pulls}', m.surplusPulls)
        : (primoIconSm + ' ' + c.mileNeed.replace('{pulls}', m.diffPulls).replace('{primos}', m.extraPrimos.toLocaleString()));
      return '<div class="mile-item">' +
        '<div class="mile-top">' +
        '<span class="mile-q">' + Math.round(m.q * 100) + '%</span>' +
        '<div class="mile-bar-bg">' +
        '<div class="mile-bar-fill ' + (m.met ? 'met' : '') + '" style="width:' + barPct.toFixed(1) + '%"></div>' +
        '<div class="mile-budget-mark" style="left:' + budPct.toFixed(1) + '%"></div>' +
        '</div>' +
        '<span class="mile-pulls">' + m.pulls + (state.lang === 'en' ? '' : ' 抽') + '</span>' +
        '</div>' +
        '<div class="mile-sub inline-icon-label ' + (m.met ? 'met' : 'need') + '">' + sub + '</div>' +
        '</div>';
    }).join('');
  }

  function renderRemaining(res) {
    var c = getCopy();
    var box = $('remainingContainer');
    if (!res.remaining) {
      box.innerHTML = '<div class="verdict-box" style="margin:0;">' + c.remImpossible.replace('{raw}', res.budget.rawPulls) + '</div>';
      return;
    }

    var rows = [
      { name: c.remMean, d: res.remaining.mean, prefix: '' },
      { name: c.remP10, d: res.remaining.p10, prefix: '≤ ' },
      { name: c.remP50, d: res.remaining.p50, prefix: '≤ ' },
      { name: c.remP90, d: res.remaining.p90, prefix: '≤ ' }
    ];

    box.innerHTML = '<table class="clean-table"><thead><tr>' +
      '<th>' + c.remColCase + '</th><th>' + c.remColSpent + '</th><th>' + c.remColLeft + '</th>' +
      '</tr></thead><tbody>' +
      rows.map(function (r) {
        var sp = r.prefix + (r.prefix ? Math.round(r.d.spent) : r.d.spent.toFixed(1)) + (state.lang === 'en' ? '' : ' 抽');
        return '<tr><td>' + r.name + '</td><td>' + sp + '</td><td style="font-family:var(--font-num); font-weight:800; color:var(--accent-deep);">' + r.d.remainingPrimos.toLocaleString() + '</td></tr>';
      }).join('') +
      '</tbody></table>';
  }

  function heatTier(p) {
    if (p < 0.00005) return 'tier-0';
    if (p < 0.005) return 'tier-1';
    if (p < 0.05) return 'tier-2';
    if (p < 0.20) return 'tier-3';
    if (p < 0.50) return 'tier-4';
    return 'tier-5';
  }

  function renderHeatmap(res) {
    var c = getCopy();
    var box = $('heatmapContainer');
    var dualOnly = res.input.charTarget === 0 && res.input.weaponMode === 'dual' && res.dualPairGrid;

    $('uiHeatDesc').textContent = dualOnly ? c.heatDescDual : c.heatDescSingle;

    var grid, rowsN, colsN, rowFmt, colFmt, goalR, goalC;
    if (dualOnly) {
      grid = res.dualPairGrid;
      rowsN = res.input.weaponTargetA;
      colsN = res.input.weaponTargetB;
      rowFmt = c.heatRowA;
      colFmt = c.heatColB;
      goalR = rowsN;
      goalC = colsN;
    } else {
      grid = res.matrix;
      rowsN = res.input.charTarget;
      colsN = res.input.weaponTargetTotal;
      rowFmt = c.heatRowChar;
      colFmt = c.heatColWep;
      goalR = rowsN;
      goalC = colsN;
    }

    var html = '<table class="heatmap-table"><thead><tr><th></th>';
    for (var j = 0; j <= colsN; j++) {
      html += '<th>' + colFmt.replace('{k}', j).replace('{n}', colsN) + '</th>';
    }
    html += '</tr></thead><tbody>';

    for (var i = 0; i <= rowsN; i++) {
      html += '<tr><th class="row-hdr">' + rowFmt.replace('{k}', i).replace('{n}', rowsN) + '</th>';
      for (var j2 = 0; j2 <= colsN; j2++) {
        var p = grid[i][j2];
        var missing = (goalR - i) + (goalC - j2);
        var isGoal = missing === 0;
        var sub = isGoal ? c.heatAllDone : c.heatShort.replace('{k}', missing);
        var pStr = p < 0.0001 && p > 0 ? '<0.01%' : (p * 100).toFixed(2) + '%';
        html += '<td><div class="hm-cell ' + heatTier(p) + (isGoal ? ' is-goal' : '') + '">' +
          '<div class="hm-prob">' + pStr + '</div>' +
          '<div class="hm-sub">' + sub + '</div>' +
          '</div></td>';
      }
      html += '</tr>';
    }
    html += '</tbody></table>';
    box.innerHTML = html;
  }

  function renderReferenceTables(force) {
    var key = state.model + '|' + state.lang + '|' + state.refTab + '|' + state.refCompM + '|' + state.refCharCr;
    if (!force && key === lastRefRenderKey) return;
    lastRefRenderKey = key;

    var c = getCopy();
    var mKey = state.model;
    if (!refTablesCache[mKey]) {
      refTablesCache[mKey] = Engine.generateReferenceTables(mKey);
    }
    var tables = refTablesCache[mKey];

    document.querySelectorAll('[data-ref-tab]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-ref-tab') === state.refTab);
    });

    var subCtrl = $('refSubControls');
    var container = $('refTableContainer');
    var note = $('refFooterNote');
    var qCols = tables.quantiles.map(function (q) { return '<th>' + Math.round(q * 100) + '%</th>'; }).join('');

    if (state.refTab === 'comp') {
      var mOpts = [0, 1, 2, 3, 4, 5].map(function (m) {
        return '<button type="button" class="pill-btn ' + (state.refCompM === m ? 'active' : '') + '" data-ref-m="' + m + '" style="padding:4px 12px; font-size:12px;">' + (state.lang === 'en' ? ('R' + m + ' Weapon') : ('N命' + m + '精')) + '</button>';
      }).join('');
      subCtrl.innerHTML = mOpts;
      subCtrl.querySelectorAll('[data-ref-m]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.refCompM = Number(b.getAttribute('data-ref-m'));
          renderReferenceTables();
        });
      });

      var rows = tables.comprehensive[state.refCompM];
      container.innerHTML = '<table class="ref-table"><thead><tr><th>' + c.refColTarget + '</th>' + qCols + '<th>' + c.refColExp + '</th></tr></thead><tbody>' +
        rows.map(function (r, idx) {
          var lbl = state.lang === 'en' ? ('C' + (r.meta.charTarget - 1) + ' R' + r.meta.weaponTarget) : r.label;
          return '<tr data-apply-type="comp" data-idx="' + idx + '"><td>' + lbl + '</td>' +
            r.quantiles.map(function (q) { return '<td>' + q + '</td>'; }).join('') +
            '<td class="exp-col">' + r.expected.toFixed(2) + '</td></tr>';
        }).join('') +
        '</tbody></table>';
      note.textContent = state.lang === 'en'
        ? 'Comprehensive table uses stationary Capturing Radiance distribution (c∈{0,1,2,3} = [4/11, 4/11, 2/11, 1/11], E=90.61 pulls/UP) + fresh 0 pity.'
        : '综合表采用捕获明光平稳分布（计数器 0/1/2/3 权重为 4/11, 4/11, 2/11, 1/11，单 UP 期望 90.61 抽）与武器池 1 命定值（单把期望 86.53 抽），与图 1 保守分位表逐格对齐。';

      container.querySelectorAll('tbody tr').forEach(function (tr) {
        tr.tabIndex = 0;
        tr.addEventListener('click', function () {
          var r = rows[Number(tr.getAttribute('data-idx'))];
          applyPresetToForm(r.meta);
        });
      });
    } else if (state.refTab === 'char') {
      var crList = ['stationary', 0, 1, 2, 3];
      subCtrl.innerHTML = crList.map(function (cr) {
        var lbl = cr === 'stationary' ? c.crOptions.stationary : ('计数器 = ' + cr);
        if (state.lang === 'en' && cr !== 'stationary') lbl = 'Counter = ' + cr;
        return '<button type="button" class="pill-btn ' + (String(state.refCharCr) === String(cr) ? 'active' : '') + '" data-ref-cr="' + cr + '" style="padding:4px 12px; font-size:12px;">' + lbl + '</button>';
      }).join('');
      subCtrl.querySelectorAll('[data-ref-cr]').forEach(function (b) {
        b.addEventListener('click', function () {
          var v = b.getAttribute('data-ref-cr');
          state.refCharCr = v === 'stationary' ? 'stationary' : Number(v);
          renderReferenceTables();
        });
      });

      var group = tables.charByCounter[state.refCharCr];
      var allCharRows = group.noGuarantee.concat(group.guarantee);
      container.innerHTML = '<table class="ref-table"><thead><tr><th>' + c.refColTarget + '</th>' + qCols + '<th>' + c.refColExp + '</th></tr></thead><tbody>' +
        allCharRows.map(function (r, idx) {
          var lbl = state.lang === 'en'
            ? ('C' + (r.meta.charTarget - 1) + (r.meta.charGuarantee ? ' (Guar.)' : ' (50/50)'))
            : r.label;
          return '<tr data-idx="' + idx + '"><td>' + lbl + '</td>' +
            r.quantiles.map(function (q) { return '<td>' + q + '</td>'; }).join('') +
            '<td class="exp-col">' + r.expected.toFixed(2) + '</td></tr>';
        }).join('') +
        '</tbody></table>';
      note.textContent = c.crDesc[String(state.refCharCr)];

      container.querySelectorAll('tbody tr').forEach(function (tr) {
        tr.tabIndex = 0;
        tr.addEventListener('click', function () {
          var r = allCharRows[Number(tr.getAttribute('data-idx'))];
          applyPresetToForm(Object.assign({}, r.meta, { weaponTarget: 0, weaponMode: 'single' }));
        });
      });
    } else {
      subCtrl.innerHTML = '';
      var dualOpt = tables.weaponDualOptimal;
      var dualConv = tables.weaponDualConventional;
      var sing = tables.weaponSingle;

      var html = '<table class="ref-table"><thead><tr><th>' + c.refColTarget + '</th>' + qCols + '<th>' + c.refColExp + '</th><th>' + c.refColSave + '</th></tr></thead><tbody>';
      dualOpt.forEach(function (r, idx) {
        var lbl = state.lang === 'en' ? (r.meta.weaponTargetA + '+' + r.meta.weaponTargetB + ' Optimal') : r.label;
        html += '<tr data-wkind="opt" data-idx="' + idx + '"><td>' + lbl + '</td>' +
          r.quantiles.map(function (q) { return '<td>' + q + '</td>'; }).join('') +
          '<td class="exp-col">' + r.expected.toFixed(2) + '</td>' +
          '<td class="save-col">-' + r.savedVsConv.toFixed(2) + '</td></tr>';
      });
      dualConv.forEach(function (r, idx) {
        var lbl = state.lang === 'en' ? (r.meta.weaponTargetA + '+' + r.meta.weaponTargetB + ' Conv.') : r.label;
        html += '<tr data-wkind="conv" data-idx="' + idx + '" style="opacity:0.78;"><td>' + lbl + '</td>' +
          r.quantiles.map(function (q) { return '<td>' + q + '</td>'; }).join('') +
          '<td class="exp-col">' + r.expected.toFixed(2) + '</td><td>—</td></tr>';
      });
      sing.forEach(function (r, idx) {
        var lbl = state.lang === 'en' ? ('R' + r.meta.weaponTarget + ' (Single)') : r.label;
        html += '<tr data-wkind="sing" data-idx="' + idx + '"><td>' + lbl + '</td>' +
          r.quantiles.map(function (q) { return '<td>' + q + '</td>'; }).join('') +
          '<td class="exp-col">' + r.expected.toFixed(2) + '</td><td>—</td></tr>';
      });
      html += '</tbody></table>';
      container.innerHTML = html;
      note.textContent = state.lang === 'en'
        ? 'Dual-UP Optimal Strategy (b23.tv/xcibTwG): when charting A and losing first 5★ to a Standard weapon, cancel & re-chart A to save up to 65.84 expected pulls on 5+5.'
        : '双 UP 武器最优策略（b23.tv/xcibTwG）：当目标为双 UP 各 N 把（N+N）时，若定轨 A 后先歪出常驻武器，立即「取消并重新定轨 A」可大幅降低期望（1+1 省 4.16 抽，5+5 省 65.84 抽）！';

      container.querySelectorAll('tbody tr').forEach(function (tr) {
        tr.tabIndex = 0;
        tr.addEventListener('click', function () {
          var kind = tr.getAttribute('data-wkind');
          var idx = Number(tr.getAttribute('data-idx'));
          var row = kind === 'opt' ? dualOpt[idx] : (kind === 'conv' ? dualConv[idx] : sing[idx]);
          applyPresetToForm(row.meta);
        });
      });
    }
  }

  function applyPresetToForm(meta) {
    if (meta.charTarget !== undefined) state.charTarget = meta.charTarget;
    if (meta.crCounter !== undefined) state.crCounter = meta.crCounter;
    if (meta.charGuarantee !== undefined) state.charGuarantee = meta.charGuarantee;
    if (meta.weaponMode !== undefined) state.weaponMode = meta.weaponMode;
    if (meta.weaponTarget !== undefined) state.weaponTarget = meta.weaponTarget;
    if (meta.weaponTargetA !== undefined) state.weaponTargetA = meta.weaponTargetA;
    if (meta.weaponTargetB !== undefined) state.weaponTargetB = meta.weaponTargetB;
    if (meta.dualStrategy !== undefined) state.dualStrategy = meta.dualStrategy;
    state.charPity = 0;
    state.weaponPity = 0;
    state.weaponGuarantee = false;
    state.weaponFate = false;
    saveState(state);
    syncFormFromState();
    recalculate(false);
    root.scrollTo({ top: 0, behavior: reduced.matches ? 'instant' : 'smooth' });
  }

  function recalculate(isFirst) {
    computeAsync(state, function (res) {
      lastResult = res;
      updateStaticHints(res);
      renderHero(res, isFirst);
      renderKpis(res);
      renderCdfChart(res);
      renderMilestones(res);
      renderRemaining(res);
      renderHeatmap(res);
      renderReferenceTables();
    }, !!isFirst);
  }

  function scheduleRecalc() {
    if (inputRafId) return;
    inputRafId = root.requestAnimationFrame(function () {
      inputRafId = null;
      readStateFromForm();
      recalculate(false);
    });
  }

  // Event bindings
  $('wishForm').addEventListener('input', function (e) {
    if (e.target.id === 'charPityRange') $('charPityInput').value = e.target.value;
    if (e.target.id === 'weaponPityRange') $('weaponPityInput').value = e.target.value;
    scheduleRecalc();
  });

  $('wishForm').addEventListener('change', function (event) {
    var input = event.target;
    if (input.type === 'number') {
      input.value = Math.min(Number(input.max), Math.max(Number(input.min), Math.floor(input.valueAsNumber || 0)));
    }
    readStateFromForm();
    recalculate(false);
  });

  document.querySelectorAll('[data-step-target]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var input = $(btn.getAttribute('data-step-target'));
      var step = Number(btn.getAttribute('data-step'));
      var min = Number(input.min || 0);
      var max = Number(input.max || 99);
      input.value = Math.max(min, Math.min(max, (Number(input.value) || 0) + step));
      readStateFromForm();
      recalculate(false);
    });
  });

  document.querySelectorAll('[data-dual-preset]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var n = Number(btn.getAttribute('data-dual-preset'));
      state.weaponTargetA = n;
      state.weaponTargetB = n;
      syncFormFromState();
      saveState(state);
      recalculate(false);
    });
  });

  function applyCrStreakHelper(changedField) {
    if (changedField === 'loss' && state.crLossStreak > 0) {
      state.crWinStreak = 0;
    } else if (changedField === 'win' && state.crWinStreak > 0) {
      state.crLossStreak = 0;
    }
    var base = state.crBase === 0 ? 0 : 1;
    state.crCounter = Math.max(0, Math.min(3, base + state.crLossStreak - state.crWinStreak));
    syncFormFromState();
    saveState(state);
    recalculate(false);
  }

  document.querySelectorAll('[data-cr-step]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var kind = btn.getAttribute('data-cr-step');
      var delta = Number(btn.getAttribute('data-step'));
      if (kind === 'loss') {
        state.crLossStreak = Math.max(0, Math.min(3, (state.crLossStreak || 0) + delta));
      } else {
        state.crWinStreak = Math.max(0, Math.min(3, (state.crWinStreak || 0) + delta));
      }
      applyCrStreakHelper(kind);
    });
  });

  document.querySelectorAll('input[name="crBase"]').forEach(function (r) {
    r.addEventListener('change', function () {
      state.crBase = Number(r.value) === 0 ? 0 : 1;
      applyCrStreakHelper('base');
    });
  });

  if ($('crLossStreakInput')) {
    $('crLossStreakInput').addEventListener('input', function () {
      state.crLossStreak = Math.max(0, Math.min(3, Math.floor(Number($('crLossStreakInput').value) || 0)));
      applyCrStreakHelper('loss');
    });
  }
  if ($('crWinStreakInput')) {
    $('crWinStreakInput').addEventListener('input', function () {
      state.crWinStreak = Math.max(0, Math.min(3, Math.floor(Number($('crWinStreakInput').value) || 0)));
      applyCrStreakHelper('win');
    });
  }

  $('openPlanModalBtn').addEventListener('click', function () {
    planCtrl.open(getCopy());
  });
  if ($('hudPlusBtn')) {
    $('hudPlusBtn').addEventListener('click', function () {
      planCtrl.open(getCopy());
    });
  }

  $('favOpenBtn').addEventListener('click', function () { dialogCtrl.openFav(); });
  $('shareOpenBtn').addEventListener('click', function () { dialogCtrl.openShare(); });

  $('langToggleBtn').addEventListener('click', function () {
    state.lang = state.lang === 'zh' ? 'en' : 'zh';
    saveState(state);
    applyI18n();
    recalculate(false);
  });

  $('wallSortBtn').addEventListener('click', function () {
    var next = !wall.isSorted();
    wall.setSorted(next);
    $('wallSortBtn').textContent = next ? getCopy().unsort : getCopy().wallSort;
    $('wallSortBtn').classList.toggle('active', next);
  });
  $('wallReplayBtn').addEventListener('click', function () { wall.replay(); });

  $('cdfTableToggleBtn').addEventListener('click', function () {
    cdfTableOpen = !cdfTableOpen;
    $('cdfTableToggleBtn').setAttribute('aria-expanded', String(cdfTableOpen));
    $('cdfDataTableWrap').style.display = cdfTableOpen ? 'block' : 'none';
    $('tableBtnLabel').textContent = cdfTableOpen ? getCopy().cdfToggleHide : getCopy().cdfToggleShow;
  });

  document.querySelectorAll('[data-ref-tab]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.refTab = btn.getAttribute('data-ref-tab');
      saveState(state);
      renderReferenceTables();
    });
  });

  $('resetAllBtn').addEventListener('click', function () {
    var btn = $('resetAllBtn');
    var c = getCopy();
    if (!resetArmed) {
      resetArmed = true;
      btn.classList.add('confirming');
      btn.textContent = c.resetConfirm;
      clearTimeout(resetTimer);
      resetTimer = setTimeout(function () {
        resetArmed = false;
        btn.classList.remove('confirming');
        btn.textContent = getCopy().resetBtn;
      }, 3200);
      return;
    }
    resetArmed = false;
    clearTimeout(resetTimer);
    btn.classList.remove('confirming');
    btn.textContent = c.resetBtn;
    var curLang = state.lang;
    state = defaultState();
    state.lang = curLang;
    saveState(state);
    syncFormFromState();
    prevHeadlinePct = null;
    recalculate(true);
  });

  // Show a compact result when the headline scrolls away.
  if ('IntersectionObserver' in root) {
    var obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        $('mobileMinibar').classList.toggle('is-hidden', entry.isIntersecting || entry.boundingClientRect.top > 0);
      });
    }, { threshold: 0.15 });
    obs.observe($('uiHeroPct'));
  }

  var reduced = root.matchMedia('(prefers-reduced-motion: reduce)');
  document.querySelectorAll('[data-scroll]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var id = btn.dataset.scroll;
      var top = id === 'heroCardSection' ? 0 : $(id).getBoundingClientRect().top + root.scrollY - 14;
      root.scrollTo({ top: top, behavior: reduced.matches ? 'instant' : 'smooth' });
    });
  });

  if ('IntersectionObserver' in root) {
    var sections = new IntersectionObserver(function (entries) {
      var overForm = !entries[0].isIntersecting;
      $('jumpBtn').dataset.scroll = overForm ? 'analysis' : 'wishForm';
      $('jumpBtn').textContent = overForm ? getCopy().jumpAnalysis : getCopy().jumpConfig;
    });
    sections.observe($('analysis'));
  }
  if ('ResizeObserver' in root) {
    new ResizeObserver(function (entries) {
      $('wishForm').style.setProperty('--settings-height', Math.ceil(entries[0].contentRect.height) + 'px');
    }).observe($('wishForm'));
    var chartWidth = 0;
    new ResizeObserver(function (entries) {
      var width = Math.round(entries[0].contentRect.width);
      if (width !== chartWidth && lastResult) {
        chartWidth = width;
        renderCdfChart(lastResult);
      }
    }).observe($('cdfChartContainer'));
  }
  // Reference table rows are interactive with keyboard as well as touch.
  $('refTableContainer').addEventListener('keydown', function (event) {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('tr[data-idx]')) {
      event.preventDefault();
      event.target.click();
    }
  });
  // Initial boot
  applyI18n();
  syncFormFromState();
  recalculate(true);
})(typeof window !== 'undefined' ? window : this);
