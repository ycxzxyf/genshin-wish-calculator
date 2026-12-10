'use strict';

var assert = require('assert');
var Engine = require('./engine.js');

var passed = 0;
function check(name, fn) {
  fn();
  passed++;
}

// 1. Exact benchmark assertions against Figure 1 (@一棵平衡树 2024-12)
// Format: [quantiles (10,25,50,75,90,95,99), expected_str]
var FIG1 = {
  0: [
    [[32, 74, 79, 127, 155, 157, 161], '90.61'],
    [[102, 147, 176, 229, 247, 285, 313], '181.23'],
    [[179, 227, 272, 317, 366, 387, 422], '271.84'],
    [[258, 309, 365, 418, 465, 488, 538], '362.46'],
    [[337, 394, 456, 515, 564, 595, 638], '453.07'],
    [[418, 479, 546, 612, 666, 697, 751], '543.69'],
    [[500, 565, 637, 706, 765, 798, 856], '634.30']
  ],
  1: [
    [[102, 141, 176, 215, 253, 282, 292], '177.15'],
    [[177, 221, 269, 313, 362, 376, 434], '267.76'],
    [[255, 304, 361, 414, 458, 487, 527], '358.37'],
    [[334, 389, 451, 511, 562, 592, 641], '448.99'],
    [[415, 475, 542, 606, 662, 692, 749], '539.60'], // image prints 539.6
    [[496, 561, 633, 702, 761, 794, 852], '630.22'],
    [[578, 648, 723, 797, 860, 896, 959], '720.83']
  ],
  5: [
    [[403, 460, 524, 587, 643, 675, 733], '523.27'],
    [[483, 545, 615, 684, 744, 779, 843], '613.89'],
    [[564, 631, 706, 779, 843, 881, 948], '704.50'],
    [[647, 718, 797, 874, 942, 981, 1052], '795.12'],
    [[729, 805, 887, 969, 1040, 1081, 1155], '885.73'],
    [[813, 891, 978, 1063, 1138, 1181, 1258], '976.35'],
    [[896, 979, 1069, 1158, 1235, 1280, 1361], '1066.96']
  ]
};

var tables = Engine.generateReferenceTables('community');

check('Figure 1 all 88 benchmark values match exactly', function () {
  var checkedCells = 0;
  [0, 1, 5].forEach(function (M) {
    var rows = tables.comprehensive[M];
    assert.strictEqual(rows.length, 7);
    for (var N = 0; N <= 6; N++) {
      var expectedQ = FIG1[M][N][0];
      var expectedExp = FIG1[M][N][1];
      assert.deepStrictEqual(
        rows[N].quantiles,
        expectedQ,
        'Mismatch quantiles at ' + N + '命' + M + '精: got ' + JSON.stringify(rows[N].quantiles)
      );
      assert.strictEqual(
        rows[N].expected.toFixed(2),
        expectedExp,
        'Mismatch expected at ' + N + '命' + M + '精: got ' + rows[N].expected.toFixed(2)
      );
      checkedCells += 8; // 7 quantiles + 1 expected? Wait: 7 + 1 = 8 per row, wait 21 rows * 8 = 168 values!
    }
  });
  console.log('Verified ' + checkedCells + ' values from Figure 1 (21 rows x 8 metrics) — 100% exact match!');
});

// 2. Capturing Radiance Counter states
check('Capturing Radiance c=3 guarantees next 5★ is UP (E=62.30, max=90)', function () {
  var r = Engine.calculate({
    primos: 16000, fates: 0,
    charTarget: 1, charPity: 0, charGuarantee: false, crCounter: 3,
    weaponTarget: 0
  });
  assert.strictEqual(r.summary.expectedPulls.toFixed(2), '62.30');
  assert.strictEqual(r.summary.maxPulls, 90);
  var sum = 0;
  for (var i = 0; i < r.totalPdf.length; i++) sum += r.totalPdf[i];
  assert(Math.abs(sum - 1.0) < 1e-12);
});

check('Capturing Radiance c=0,1,2 for 1 copy match E=93.45 and max=180', function () {
  [0, 1, 2].forEach(function (c) {
    var r = Engine.calculate({
      primos: 16000, fates: 0,
      charTarget: 1, charPity: 0, charGuarantee: false, crCounter: c,
      weaponTarget: 0
    });
    assert.strictEqual(r.summary.expectedPulls.toFixed(2), '93.45');
    assert.strictEqual(r.summary.maxPulls, 180);
  });
});

check('Capturing Radiance c=2 vs c=0 differs at 2+ copies (2 consecutive losses trigger c=3)', function () {
  var r0 = Engine.calculate({ charTarget: 2, crCounter: 0, weaponTarget: 0 });
  var r2 = Engine.calculate({ charTarget: 2, crCounter: 2, weaponTarget: 0 });
  assert(r2.summary.expectedPulls < r0.summary.expectedPulls, 'c=2 must be cheaper than c=0 for 2 copies');
  assert(r2.summary.maxPulls === 270, 'c=2 worst case for 2 copies: lose(90)->c=3, guar(90)->c=3, CR(90) = 270 pulls');
});

// 3. Dual-UP weapon optimal vs conventional
check('Dual-UP Weapon 1+1..5+5 exact expected pulls & probability conservation', function () {
  var expectedOpt = ['136.45', '263.55', '388.51', '512.94', '637.23'];
  var expectedConv = ['140.61', '281.23', '421.84', '562.46', '703.07'];
  for (var i = 0; i < 5; i++) {
    assert.strictEqual(tables.weaponDualOptimal[i].expected.toFixed(2), expectedOpt[i]);
    assert.strictEqual(tables.weaponDualConventional[i].expected.toFixed(2), expectedConv[i]);
    var r = Engine.calculate({
      primos: 32000, fates: 0,
      charTarget: 0,
      weaponMode: 'dual', weaponTargetA: i + 1, weaponTargetB: i + 1,
      dualStrategy: 'optimal'
    });
    var sum = 0;
    for (var k = 0; k < r.totalPdf.length; k++) sum += r.totalPdf[k];
    assert(Math.abs(sum - 1.0) < 1e-12, 'PDF sum must be 1.0');
  }
});

// 4. Pull-order invariance & matrix conservation (single-weapon and dual-weapon)
check('Pull-order invariance & matrix conservation (single-weapon)', function () {
  var orders = ['interleave', 'char_first', 'weapon_first'];
  var results = orders.map(function (ord) {
    return Engine.calculate({
      primos: 28800, fates: 25,
      charTarget: 3, charPity: 35, charGuarantee: false, crCounter: 1,
      weaponMode: 'single', weaponTarget: 2, weaponPity: 20, weaponGuarantee: false, weaponFate: false,
      order: ord
    });
  });

  for (var i = 0; i < results.length; i++) {
    var r = results[i];
    assert(Math.abs(r.summary.allProb - results[0].summary.allProb) < 1e-12, 'allProb invariant');
    assert(Math.abs(r.summary.pS - r.summary.allProb) < 1e-12, 'pS matches allProb');
    assert(Math.abs(r.summary.expectedPulls - results[0].summary.expectedPulls) < 1e-12, 'expected invariant');

    var matSum = 0;
    for (var a = 0; a < r.matrix.length; a++) {
      for (var b = 0; b < r.matrix[a].length; b++) {
        assert(r.matrix[a][b] >= -1e-15, 'non-negative cell');
        matSum += r.matrix[a][b];
      }
    }
    assert(Math.abs(matSum - 1.0) < 1e-10, 'matrix sum == 1.0, got ' + matSum + ' for ' + orders[i]);
    assert.strictEqual(r.summary.tiles[0] + r.summary.tiles[1] + r.summary.tiles[2], 100);
  }
});

check('Pull-order invariance & matrix conservation (dual-weapon)', function () {
  var orders = ['interleave', 'char_first', 'weapon_first'];
  var results = orders.map(function (ord) {
    return Engine.calculate({
      primos: 40000, fates: 30,
      charTarget: 2, charPity: 12, charGuarantee: true, crCounter: 2,
      weaponMode: 'dual', weaponTargetA: 2, weaponTargetB: 1, weaponPity: 15, weaponGuarantee: false, weaponFate: false,
      dualStrategy: 'optimal',
      order: ord
    });
  });

  for (var i = 0; i < results.length; i++) {
    var r = results[i];
    assert(Math.abs(r.summary.allProb - results[0].summary.allProb) < 1e-12, 'dual allProb invariant');
    assert(Math.abs(r.summary.pS - r.summary.allProb) < 1e-12, 'dual pS matches allProb');
    var matSum = 0;
    for (var a = 0; a < r.matrix.length; a++) {
      for (var b = 0; b < r.matrix[a].length; b++) {
        assert(r.matrix[a][b] >= -1e-15);
        matSum += r.matrix[a][b];
      }
    }
    assert(Math.abs(matSum - 1.0) < 1e-10, 'dual matrix sum == 1.0, got ' + matSum + ' for ' + orders[i]);
  }
});

// 5. Edge cases
check('Edge cases (0 budget, 0 targets, recycle, official model, full budget)', function () {
  var zTarget = Engine.calculate({ primos: 1600, charTarget: 0, weaponTarget: 0 });
  assert.strictEqual(zTarget.summary.allProb, 1);
  assert.strictEqual(zTarget.summary.maxPulls, 0);

  var zBudget = Engine.calculate({ primos: 0, fates: 0, charTarget: 1, weaponTarget: 0 });
  assert.strictEqual(zBudget.summary.allProb, 0);

  var fullBudget = Engine.calculate({ primos: 160000, fates: 0, charTarget: 1, weaponTarget: 1, recycle: true });
  assert.strictEqual(fullBudget.summary.allProb, 1);
  assert.strictEqual(fullBudget.summary.tiles[0], 100);
  assert(fullBudget.budget.effPullsExact > fullBudget.budget.rawPulls);

  var official = Engine.calculate({ primos: 16000, charTarget: 1, weaponTarget: 0, model: 'official' });
  assert(official.summary.expectedPulls > 90.61);

  var pity89 = Engine.calculate({ primos: 160, charTarget: 1, charPity: 89, charGuarantee: true, weaponTarget: 0 });
  assert.strictEqual(pity89.summary.allProb, 1);
  assert.strictEqual(pity89.summary.maxPulls, 1);
});

console.log('All ' + passed + ' verification suites passed!');
