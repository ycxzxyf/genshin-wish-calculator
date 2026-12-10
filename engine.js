(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GenshinEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PRIMO_PER_PULL = 160;

  // Starglitter (无主星辉) expected return per pull when all 4★ characters are C6:
  // Character banner: ~13.0% 4★ rate (incl. 10-pull pity). Half of base 4★ or UP 4★ are characters (~5/6 chars, 1/6 weapons overall)
  // Using community GGanalysis-aligned constants: ~0.1170 fates/pull on character banner, ~0.0667 fates/pull on weapon banner.
  var REBATE_CHAR = 0.1170;
  var REBATE_WEAPON = 0.0667;

  // Stationary Capturing Radiance counter distribution [c=0, c=1, c=2, c=3]
  // Under conservative BV13XBiYZErT model (c=0,1,2 have 50% win, c=3 has 100% CR -> resets to 1):
  // Balance equations: pi0 = 0.5*pi0 + 0.5*pi1 => pi0=pi1; pi2 = 0.5*pi1 + 0.5*pi2... wait:
  // Exact stationary chain on {0,1,2,3} per 50/50 event:
  // 0 -> 0 (0.5), 1 (0.5)
  // 1 -> 0 (0.5), 2 (0.5)
  // 2 -> 1 (0.5), 3 (0.5)
  // 3 -> 1 (1.0)
  // Solving: pi0 = pi1 = 4/11, pi2 = 2/11, pi3 = 1/11. Average win rate = 0.5*(10/11) + 1*(1/11) = 6/11 (54.545%),
  // expected golds per UP = 16/11 = 1.454545...
  var CR_STATIONARY = [4 / 11, 4 / 11, 2 / 11, 1 / 11];

  function charRate(pullNum, model) {
    if (pullNum >= 90) return 1.0;
    if (model === 'official') return 0.006;
    if (pullNum <= 73) return 0.006;
    return Math.min(1.0, 0.006 + 0.06 * (pullNum - 73));
  }

  function weaponRate(pullNum, model) {
    if (pullNum >= 80) return 1.0;
    if (model === 'official') return 0.007;
    if (pullNum <= 62) return 0.007;
    if (pullNum <= 73) return 0.007 + 0.07 * (pullNum - 62);
    return Math.min(1.0, 0.777 + 0.035 * (pullNum - 73));
  }

  function getNextPullRate(pool, pity, model) {
    var nextPull = Math.max(1, Math.floor(pity) + 1);
    return pool === 'char' ? charRate(nextPull, model) : weaponRate(nextPull, model);
  }

  function buildFirstGoldPdf(pool, startPity, model) {
    var hard = pool === 'char' ? 90 : 80;
    var p0 = Math.max(0, Math.min(hard - 1, Math.floor(startPity || 0)));
    var rem = hard - p0;
    var pdf = new Float64Array(rem + 1);
    var surv = 1.0;
    for (var d = 1; d <= rem; d++) {
      var r = pool === 'char' ? charRate(p0 + d, model) : weaponRate(p0 + d, model);
      pdf[d] = surv * r;
      surv *= (1.0 - r);
    }
    return pdf;
  }

  function convolve(a, b) {
    var out = new Float64Array(a.length + b.length - 1);
    for (var i = 0; i < a.length; i++) {
      var ai = a[i];
      if (ai === 0) continue;
      for (var j = 0; j < b.length; j++) {
        out[i + j] += ai * b[j];
      }
    }
    return out;
  }

  function addInto(target, src, scale) {
    var s = scale === undefined ? 1 : scale;
    for (var i = 0; i < src.length; i++) {
      target[i] += src[i] * s;
    }
  }

  function buildCdf(pdf) {
    var cdf = new Float64Array(pdf.length);
    var acc = 0;
    for (var i = 0; i < pdf.length; i++) {
      acc += pdf[i];
      cdf[i] = acc > 1 ? 1 : acc;
    }
    return cdf;
  }

  // Build gold sum CDFs: sumPdf[m] = PDF of pulls for m golds (first gold from startPity, rest fresh)
  // Returns { pdfs, cdfs } up to maxM golds.
  function buildGoldChains(pool, startPity, maxM, model) {
    var first = buildFirstGoldPdf(pool, startPity, model);
    var fresh = startPity === 0 ? first : buildFirstGoldPdf(pool, 0, model);
    var pdfs = new Array(maxM + 1);
    var cdfs = new Array(maxM + 1);
    pdfs[0] = new Float64Array([1.0]);
    cdfs[0] = new Float64Array([1.0]);
    for (var m = 1; m <= maxM; m++) {
      pdfs[m] = m === 1 ? first : convolve(pdfs[m - 1], fresh);
      cdfs[m] = buildCdf(pdfs[m]);
    }
    return { first: first, fresh: fresh, pdfs: pdfs, cdfs: cdfs };
  }

  function cdfAt(cdf, pulls) {
    if (pulls < 0) return 0;
    if (pulls >= cdf.length - 1) return cdf[cdf.length - 1];
    var lo = Math.floor(pulls);
    var frac = pulls - lo;
    if (frac === 0) return cdf[lo];
    return cdf[lo] * (1 - frac) + cdf[lo + 1] * frac;
  }

  function pdfTrimLength(pdf) {
    for (var i = pdf.length - 1; i >= 0; i--) {
      if (pdf[i] > 1e-14) return i;
    }
    return 0;
  }

  function expectedFromPdf(pdf) {
    var s = 0;
    for (var i = 1; i < pdf.length; i++) {
      s += i * pdf[i];
    }
    return s;
  }

  function quantileFromCdf(cdf, q) {
    for (var i = 0; i < cdf.length; i++) {
      if (cdf[i] >= q - 1e-12) return i;
    }
    return cdf.length - 1;
  }

  // Exact probability that within `pulls` pulls, the user gets AT LEAST `m` golds: cdfs[m][pulls]
  // Exact probability of getting EXACLTY `m` golds in `pulls` pulls: F_m(pulls) - F_{m+1}(pulls)
  function exactGoldCountProbs(cdfs, maxM, pulls) {
    var p = new Float64Array(maxM + 1);
    var n = Math.max(0, Math.floor(pulls));
    for (var m = 0; m < maxM; m++) {
      var fm = n < cdfs[m].length ? cdfs[m][n] : 1.0;
      var fm1 = n < cdfs[m + 1].length ? cdfs[m + 1][n] : 1.0;
      p[m] = Math.max(0, fm - fm1);
    }
    var flast = n < cdfs[maxM].length ? cdfs[maxM][n] : 1.0;
    p[maxM] = Math.max(0, flast);
    return p;
  }

  // =========================================================================
  // Character Pool: Capturing Radiance Counter Model (BV13XBiYZErT)
  // =========================================================================
  // Computes:
  // - completionPdf: total pull PDF to get `target` UP copies
  // - copyProbs(pulls): array of length target+1 giving P(got k copies in `pulls` pulls)
  // - stage1ByCounter: if target >= 1, map of exit counter c' -> pull PDF for getting 1st copy
  // - totalPdfFromCounter(initC, copies, startPity): helper for stage 3
  function runCharModel(target, pity, guarantee, crState, model, startChains) {
    if (target <= 0) {
      return {
        totalPdf: new Float64Array([1.0]),
        copyProbs: function () { return new Float64Array([1.0]); },
        stage1ByCounter: null,
        maxGolds: 0
      };
    }

    var maxGolds = 2 * target + 2;
    var chains = startChains || buildGoldChains('char', pity, maxGolds, model);

    // State index: (k * 8) + (g * 4) + c, where k in [0..target-1], g in {0,1}, c in {0..3}
    // Absorbing states: reached k === target (tracked per exit counter c in stage 1, or summed)
    var numStates = target * 8;
    var state = new Float64Array(numStates);
    var initG = guarantee ? 1 : 0;

    if (crState === 'stationary' || crState === null || crState === undefined) {
      for (var c0 = 0; c0 < 4; c0++) {
        state[initG * 4 + c0] = CR_STATIONARY[c0];
      }
    } else if (typeof crState === 'object' && crState.length === 4) {
      for (var c1 = 0; c1 < 4; c1++) {
        state[initG * 4 + c1] = crState[c1];
      }
    } else {
      var ic = Math.max(0, Math.min(3, Math.floor(Number(crState) || 0)));
      state[initG * 4 + ic] = 1.0;
    }

    // Track occupancy by k at each gold m = 0..maxGolds (including absorbed k=target)
    var occByGold = new Array(maxGolds + 1);
    var hitTargetAtGold = new Float64Array(maxGolds + 1);
    // Also track hitting k === 1 at gold m split by exit counter c' (for interleave stage 1 -> stage 3)
    var hitOneAtGoldByC = [
      new Float64Array(maxGolds + 1),
      new Float64Array(maxGolds + 1),
      new Float64Array(maxGolds + 1),
      new Float64Array(maxGolds + 1)
    ];

    function summarizeOcc(arr, absorbed) {
      var out = new Float64Array(target + 1);
      for (var k = 0; k < target; k++) {
        var sum = 0;
        var base = k * 8;
        for (var i = 0; i < 8; i++) sum += arr[base + i];
        out[k] = sum;
      }
      out[target] = absorbed;
      return out;
    }

    var absorbed = 0;
    occByGold[0] = summarizeOcc(state, absorbed);

    for (var m = 1; m <= maxGolds; m++) {
      var nxt = new Float64Array(numStates);
      for (var k = 0; k < target; k++) {
        for (var g = 0; g < 2; g++) {
          for (var c = 0; c < 4; c++) {
            var p = state[k * 8 + g * 4 + c];
            if (p === 0) continue;

            if (g === 1) {
              // Guaranteed UP, counter unchanged
              if (k + 1 === target) {
                hitTargetAtGold[m] += p;
                absorbed += p;
              } else {
                nxt[(k + 1) * 8 + 0 * 4 + c] += p;
              }
              if (k === 0) hitOneAtGoldByC[c][m] += p;
            } else if (c === 3) {
              // Capturing Radiance guaranteed (100%), counter resets to 1
              if (k + 1 === target) {
                hitTargetAtGold[m] += p;
                absorbed += p;
              } else {
                nxt[(k + 1) * 8 + 0 * 4 + 1] += p;
              }
              if (k === 0) hitOneAtGoldByC[1][m] += p;
            } else {
              // 50/50 conservative model
              var cWin = Math.max(0, c - 1);
              var cLose = c + 1;
              var pHalf = p * 0.5;
              if (k + 1 === target) {
                hitTargetAtGold[m] += pHalf;
                absorbed += pHalf;
              } else {
                nxt[(k + 1) * 8 + 0 * 4 + cWin] += pHalf;
              }
              if (k === 0) hitOneAtGoldByC[cWin][m] += pHalf;

              nxt[k * 8 + 1 * 4 + cLose] += pHalf;
            }
          }
        }
      }
      state = nxt;
      occByGold[m] = summarizeOcc(state, absorbed);
    }

    // Build total completion pull PDF
    var maxLen = 1;
    for (var m1 = 1; m1 <= maxGolds; m1++) {
      if (hitTargetAtGold[m1] > 0 && chains.pdfs[m1].length > maxLen) {
        maxLen = chains.pdfs[m1].length;
      }
    }
    var totalPdf = new Float64Array(maxLen);
    for (var m2 = 1; m2 <= maxGolds; m2++) {
      if (hitTargetAtGold[m2] > 0) {
        addInto(totalPdf, chains.pdfs[m2], hitTargetAtGold[m2]);
      }
    }

    // Stage 1 PDFs by exit counter (only up to 2 golds needed to get 1st UP)
    var stage1ByCounter = null;
    if (target >= 1) {
      var s1MaxLen = chains.pdfs[2].length;
      stage1ByCounter = [
        new Float64Array(s1MaxLen),
        new Float64Array(s1MaxLen),
        new Float64Array(s1MaxLen),
        new Float64Array(s1MaxLen)
      ];
      for (var cOut = 0; cOut < 4; cOut++) {
        for (var gm = 1; gm <= 2; gm++) {
          if (hitOneAtGoldByC[cOut][gm] > 0) {
            addInto(stage1ByCounter[cOut], chains.pdfs[gm], hitOneAtGoldByC[cOut][gm]);
          }
        }
      }
    }

    return {
      totalPdf: totalPdf,
      chains: chains,
      maxGolds: maxGolds,
      stage1ByCounter: stage1ByCounter,
      copyProbs: function (pulls) {
        var gp = exactGoldCountProbs(chains.cdfs, maxGolds, pulls);
        var res = new Float64Array(target + 1);
        for (var m = 0; m <= maxGolds; m++) {
          var w = gp[m];
          if (w === 0) continue;
          var occ = occByGold[m];
          for (var k = 0; k <= target; k++) {
            res[k] += w * occ[k];
          }
        }
        return res;
      }
    };
  }

  // =========================================================================
  // Weapon Pool: Single Target (1 Fate Point) & Dual-UP Bellman Optimal DP
  // =========================================================================
  var DUAL_MAX_N = 5;
  var DUAL_BELLMAN = (function solveDualBellman() {
    var N = DUAL_MAX_N;
    var size = (N + 1) * (N + 1);
    var V0 = new Float64Array(size * 2);
    var V1 = new Float64Array(size * 4);
    var pol0 = new Uint8Array(size * 2);    // 0: chart A, 1: chart B
    var pol1 = new Uint8Array(size * 4);    // 0: KEEP, 1: RESET

    function idx0(a, b, u) { return ((a * (N + 1) + b) * 2) + u; }
    function idx1(a, b, u, c) { return (((a * (N + 1) + b) * 2 + u) * 2) + c; }

    for (var s = 1; s <= 2 * N; s++) {
      for (var a = 0; a <= Math.min(N, s); a++) {
        var b = s - a;
        if (b > N) continue;
        for (var iter = 0; iter < 80; iter++) {
          for (var u = 0; u < 2; u++) {
            for (var c = 0; c < 2; c++) {
              var na = Math.max(0, a - (c === 0 ? 1 : 0));
              var nb = Math.max(0, b - (c === 1 ? 1 : 0));
              var costKeep = 1.0 + V0[idx0(na, nb, 0)];
              var costReset = V0[idx0(a, b, u)];
              var i1 = idx1(a, b, u, c);
              if (costReset < costKeep - 1e-12) {
                V1[i1] = costReset;
                pol1[i1] = 1;
              } else {
                V1[i1] = costKeep;
                pol1[i1] = 0;
              }
            }
          }
          for (var u2 = 0; u2 < 2; u2++) {
            var best = 1e18;
            var bestC = 0;
            for (var c2 = 0; c2 < 2; c2++) {
              var na0 = Math.max(0, a - (c2 === 0 ? 1 : 0));
              var nb0 = Math.max(0, b - (c2 === 1 ? 1 : 0));
              var na1 = Math.max(0, a - (c2 === 1 ? 1 : 0));
              var nb1 = Math.max(0, b - (c2 === 0 ? 1 : 0));
              var val;
              if (u2 === 1) {
                val = 1.0 + 0.5 * V0[idx0(na0, nb0, 0)] + 0.5 * V1[idx1(na1, nb1, 0, c2)];
              } else {
                val = 1.0 + 0.375 * V0[idx0(na0, nb0, 0)] + 0.375 * V1[idx1(na1, nb1, 0, c2)] + 0.25 * V1[idx1(a, b, 1, c2)];
              }
              if (val < best) {
                best = val;
                bestC = c2;
              }
            }
            V0[idx0(a, b, u2)] = best;
            pol0[idx0(a, b, u2)] = bestC;
          }
        }
      }
    }

    return {
      V0: V0,
      V1: V1,
      pol0: pol0,
      pol1: pol1,
      idx0: idx0,
      idx1: idx1
    };
  })();

  function getDualOptimalAdvice(needA, needB, upPity, fatePoint, charted) {
    var a = Math.max(0, Math.min(DUAL_MAX_N, Math.floor(needA || 0)));
    var b = Math.max(0, Math.min(DUAL_MAX_N, Math.floor(needB || 0)));
    var u = upPity ? 1 : 0;
    var f = fatePoint ? 1 : 0;
    var c = charted === 1 ? 1 : 0;
    if (a === 0 && b === 0) return { action: 'done', chart: 0 };
    if (f === 1) {
      var reset = DUAL_BELLMAN.pol1[DUAL_BELLMAN.idx1(a, b, u, c)] === 1;
      if (reset) {
        var nextChart = DUAL_BELLMAN.pol0[DUAL_BELLMAN.idx0(a, b, u)];
        return { action: 'cancel_rechart', chart: nextChart };
      }
      return { action: 'keep', chart: c };
    }
    var optC = DUAL_BELLMAN.pol0[DUAL_BELLMAN.idx0(a, b, u)];
    return { action: 'chart', chart: optC };
  }

  // Single-target weapon pool (0..10 copies)
  function runSingleWeaponModel(target, pity, upPity, fatePoint, model, startChains) {
    if (target <= 0) {
      return {
        totalPdf: new Float64Array([1.0]),
        copyProbs: function () { return new Float64Array([1.0]); },
        pairProbs: function () { return [new Float64Array([1.0])]; },
        stage1Exit: null,
        maxGolds: 0
      };
    }

    var maxGolds = 2 * target + 2;
    var chains = startChains || buildGoldChains('weapon', pity, maxGolds, model);

    // State: (k * 4) + (u * 2) + f, k in [0..target-1]
    var numStates = target * 4;
    var state = new Float64Array(numStates);
    var u0 = upPity ? 1 : 0;
    var f0 = fatePoint ? 1 : 0;
    state[u0 * 2 + f0] = 1.0;

    var occByGold = new Array(maxGolds + 1);
    var hitTargetAtGold = new Float64Array(maxGolds + 1);
    var hitOneAtGold = new Float64Array(maxGolds + 1);

    function summarize(arr, absorbed) {
      var out = new Float64Array(target + 1);
      for (var k = 0; k < target; k++) {
        var b = k * 4;
        out[k] = arr[b] + arr[b + 1] + arr[b + 2] + arr[b + 3];
      }
      out[target] = absorbed;
      return out;
    }

    var absorbed = 0;
    occByGold[0] = summarize(state, absorbed);

    for (var m = 1; m <= maxGolds; m++) {
      var nxt = new Float64Array(numStates);
      for (var k = 0; k < target; k++) {
        for (var u = 0; u < 2; u++) {
          for (var f = 0; f < 2; f++) {
            var p = state[k * 4 + u * 2 + f];
            if (p === 0) continue;
            if (f === 1) {
              if (k + 1 === target) { hitTargetAtGold[m] += p; absorbed += p; }
              else nxt[(k + 1) * 4] += p;
              if (k === 0) hitOneAtGold[m] += p;
            } else if (u === 1) {
              if (k + 1 === target) { hitTargetAtGold[m] += p * 0.5; absorbed += p * 0.5; }
              else nxt[(k + 1) * 4] += p * 0.5;
              if (k === 0) hitOneAtGold[m] += p * 0.5;
              nxt[k * 4 + 1] += p * 0.5; // u=0, f=1
            } else {
              if (k + 1 === target) { hitTargetAtGold[m] += p * 0.375; absorbed += p * 0.375; }
              else nxt[(k + 1) * 4] += p * 0.375;
              if (k === 0) hitOneAtGold[m] += p * 0.375;
              nxt[k * 4 + 1] += p * 0.375; // u=0, f=1
              nxt[k * 4 + 3] += p * 0.25;  // u=1, f=1
            }
          }
        }
      }
      state = nxt;
      occByGold[m] = summarize(state, absorbed);
    }

    var maxLen = 1;
    for (var m1 = 1; m1 <= maxGolds; m1++) {
      if (hitTargetAtGold[m1] > 0 && chains.pdfs[m1].length > maxLen) {
        maxLen = chains.pdfs[m1].length;
      }
    }
    var totalPdf = new Float64Array(maxLen);
    for (var m2 = 1; m2 <= maxGolds; m2++) {
      if (hitTargetAtGold[m2] > 0) {
        addInto(totalPdf, chains.pdfs[m2], hitTargetAtGold[m2]);
      }
    }

    var stage1Pdf = new Float64Array(chains.pdfs[2].length);
    for (var gm = 1; gm <= 2; gm++) {
      if (hitOneAtGold[gm] > 0) addInto(stage1Pdf, chains.pdfs[gm], hitOneAtGold[gm]);
    }

    return {
      totalPdf: totalPdf,
      chains: chains,
      maxGolds: maxGolds,
      stage1Pdf: stage1Pdf,
      copyProbs: function (pulls) {
        var gp = exactGoldCountProbs(chains.cdfs, maxGolds, pulls);
        var res = new Float64Array(target + 1);
        for (var m = 0; m <= maxGolds; m++) {
          var w = gp[m];
          if (w === 0) continue;
          var occ = occByGold[m];
          for (var k = 0; k <= target; k++) res[k] += w * occ[k];
        }
        return res;
      }
    };
  }

  // Dual-UP weapon pool (targetA in 0..5, targetB in 0..5)
  function runDualWeaponModel(targetA, targetB, pity, upPity, fatePoint, strategy, model, startChains, initStateDist) {
    var A = Math.max(0, Math.min(DUAL_MAX_N, Math.floor(targetA || 0)));
    var B = Math.max(0, Math.min(DUAL_MAX_N, Math.floor(targetB || 0)));
    var W = A + B;
    if (W === 0) {
      return {
        totalPdf: new Float64Array([1.0]),
        copyProbs: function () { return new Float64Array([1.0]); },
        pairProbs: function () { return [new Float64Array([1.0])]; },
        maxGolds: 0
      };
    }

    var optimal = strategy !== 'conventional';
    var maxGolds = 2 * W + 3;
    var chains = (startChains && startChains.pdfs && startChains.pdfs.length > maxGolds)
      ? startChains
      : buildGoldChains('weapon', pity, maxGolds, model);

    // Encode state (a, b, u, f, c) where a in 0..A, b in 0..B, u in 0..1, f in 0..1, c in 0..1
    var strideB = 8;
    var strideA = (B + 1) * strideB;
    var numStates = (A + 1) * strideA;
    function sIdx(a, b, u, f, c) { return a * strideA + b * strideB + u * 4 + f * 2 + c; }

    var state = new Float64Array(numStates);
    if (initStateDist) {
      for (var i = 0; i < numStates; i++) state[i] = initStateDist[i];
    } else {
      var u0 = upPity ? 1 : 0;
      var f0 = fatePoint ? 1 : 0;
      var c0 = A > 0 ? 0 : 1;
      state[sIdx(A, B, u0, f0, c0)] = 1.0;
    }

    var occPairByGold = new Array(maxGolds + 1);
    var hitTargetAtGold = new Float64Array(maxGolds + 1);

    function summarizePair(arr) {
      // grid[gotA][gotB]
      var grid = new Array(A + 1);
      for (var ga = 0; ga <= A; ga++) grid[ga] = new Float64Array(B + 1);
      for (var a = 0; a <= A; a++) {
        for (var b = 0; b <= B; b++) {
          var sum = 0;
          var base = a * strideA + b * strideB;
          for (var j = 0; j < 8; j++) sum += arr[base + j];
          grid[A - a][B - b] += sum;
        }
      }
      return grid;
    }

    occPairByGold[0] = summarizePair(state);

    for (var m = 1; m <= maxGolds; m++) {
      var nxt = new Float64Array(numStates);
      // Absorbing state (0,0) stays at (0,0) for occupancy summaries
      for (var j0 = 0; j0 < 8; j0++) {
        nxt[j0] += state[j0];
      }

      for (var a = 0; a <= A; a++) {
        for (var b = 0; b <= B; b++) {
          if (a === 0 && b === 0) continue;
          for (var u = 0; u < 2; u++) {
            for (var f = 0; f < 2; f++) {
              for (var c = 0; c < 2; c++) {
                var p = state[sIdx(a, b, u, f, c)];
                if (p === 0) continue;

                var fEff, cEff;
                if (f === 1) {
                  if (optimal) {
                    if (DUAL_BELLMAN.pol1[DUAL_BELLMAN.idx1(a, b, u, c)] === 1) {
                      fEff = 0;
                      cEff = DUAL_BELLMAN.pol0[DUAL_BELLMAN.idx0(a, b, u)];
                    } else {
                      fEff = 1;
                      cEff = c;
                    }
                  } else {
                    // Conventional: keep fate point unless the charted weapon is already 0 needed
                    if ((c === 0 && a === 0) || (c === 1 && b === 0)) {
                      fEff = 0;
                      cEff = a > 0 ? 0 : 1;
                    } else {
                      fEff = 1;
                      cEff = c;
                    }
                  }
                } else {
                  fEff = 0;
                  cEff = optimal ? DUAL_BELLMAN.pol0[DUAL_BELLMAN.idx0(a, b, u)] : (a > 0 ? 0 : 1);
                }

                if (fEff === 1) {
                  var naF = Math.max(0, a - (cEff === 0 ? 1 : 0));
                  var nbF = Math.max(0, b - (cEff === 1 ? 1 : 0));
                  nxt[sIdx(naF, nbF, 0, 0, 0)] += p;
                  if (naF === 0 && nbF === 0) hitTargetAtGold[m] += p;
                } else if (u === 1) {
                  var na0 = Math.max(0, a - (cEff === 0 ? 1 : 0));
                  var nb0 = Math.max(0, b - (cEff === 1 ? 1 : 0));
                  var na1 = Math.max(0, a - (cEff === 1 ? 1 : 0));
                  var nb1 = Math.max(0, b - (cEff === 0 ? 1 : 0));
                  nxt[sIdx(na0, nb0, 0, 0, 0)] += p * 0.5;
                  if (na0 === 0 && nb0 === 0) hitTargetAtGold[m] += p * 0.5;
                  nxt[sIdx(na1, nb1, 0, 1, cEff)] += p * 0.5;
                  if (na1 === 0 && nb1 === 0) hitTargetAtGold[m] += p * 0.5;
                } else {
                  var na0b = Math.max(0, a - (cEff === 0 ? 1 : 0));
                  var nb0b = Math.max(0, b - (cEff === 1 ? 1 : 0));
                  var na1b = Math.max(0, a - (cEff === 1 ? 1 : 0));
                  var nb1b = Math.max(0, b - (cEff === 0 ? 1 : 0));
                  nxt[sIdx(na0b, nb0b, 0, 0, 0)] += p * 0.375;
                  if (na0b === 0 && nb0b === 0) hitTargetAtGold[m] += p * 0.375;
                  nxt[sIdx(na1b, nb1b, 0, 1, cEff)] += p * 0.375;
                  if (na1b === 0 && nb1b === 0) hitTargetAtGold[m] += p * 0.375;
                  nxt[sIdx(a, b, 1, 1, cEff)] += p * 0.25;
                }
              }
            }
          }
        }
      }
      state = nxt;
      occPairByGold[m] = summarizePair(state);
    }

    var maxLen = 1;
    for (var m1 = 1; m1 <= maxGolds; m1++) {
      if (hitTargetAtGold[m1] > 0 && chains.pdfs[m1].length > maxLen) {
        maxLen = chains.pdfs[m1].length;
      }
    }
    var totalPdf = new Float64Array(maxLen);
    for (var m2 = 1; m2 <= maxGolds; m2++) {
      if (hitTargetAtGold[m2] > 0) {
        addInto(totalPdf, chains.pdfs[m2], hitTargetAtGold[m2]);
      }
    }

    function pairProbs(pulls) {
      var gp = exactGoldCountProbs(chains.cdfs, maxGolds, pulls);
      var grid = new Array(A + 1);
      for (var ga = 0; ga <= A; ga++) grid[ga] = new Float64Array(B + 1);
      for (var m = 0; m <= maxGolds; m++) {
        var w = gp[m];
        if (w === 0) continue;
        var occ = occPairByGold[m];
        for (var ga2 = 0; ga2 <= A; ga2++) {
          for (var gb2 = 0; gb2 <= B; gb2++) {
            grid[ga2][gb2] += w * occ[ga2][gb2];
          }
        }
      }
      return grid;
    }

    function copyProbs(pulls) {
      var grid = pairProbs(pulls);
      var res = new Float64Array(W + 1);
      for (var ga = 0; ga <= A; ga++) {
        for (var gb = 0; gb <= B; gb++) {
          res[ga + gb] += grid[ga][gb];
        }
      }
      return res;
    }

    return {
      totalPdf: totalPdf,
      chains: chains,
      maxGolds: maxGolds,
      pairProbs: pairProbs,
      copyProbs: copyProbs,
      sIdx: sIdx,
      numStates: numStates
    };
  }

  // Helper for Dual-UP interleave stage 2 (stopping at first desired weapon copy) & stage 4
  function runDualInterleaveStages(A, B, pity, upPity, fatePoint, strategy, model) {
    var optimal = strategy !== 'conventional';
    var chains = buildGoldChains('weapon', pity, 2 * (A + B) + 3, model);
    var strideB = 8;
    var strideA = (B + 1) * strideB;
    var numStates = (A + 1) * strideA;
    function sIdx(a, b, u, f, c) { return a * strideA + b * strideB + u * 4 + f * 2 + c; }

    var state = new Float64Array(numStates);
    state[sIdx(A, B, upPity ? 1 : 0, fatePoint ? 1 : 0, A > 0 ? 0 : 1)] = 1.0;

    // Stage 2: run at most 2 golds to get first desired copy (a+b drops from A+B to A+B-1)
    // Wait: if initial upPity=0, gold 1 might give standard O (a+b stays A+B, u=1,f=1), then gold 2 guaranteed gives a+b-1!
    // What if optimal resets at gold 1 after O? Still takes at most 3 golds? Wait:
    // If f=1, optimal can RESET (f=0), then get another O (u=1,f=1), then at u=1 it cannot get O again!Wait:
    // Actually if u=1, O cannot happen again, so 2 golds from u=1 is impossible without gaining a weapon... EXCEPT:
    // From O (a,b, u=1, f=1, c=0), if RESET -> chart A with u=1,f=0: next gold is 0.5 A, 0.5 B! Both decrease a+b by 1!
    // So Stage 2 ALWAYS finishes within 2 golds!
    var exitPdfByState = {}; // key: sIdx -> Float64Array(chains.pdfs[2].length)
    var stage2TotalPdf = new Float64Array(chains.pdfs[2].length);

    function addExit(si, gm, prob) {
      if (prob === 0) return;
      if (!exitPdfByState[si]) exitPdfByState[si] = new Float64Array(chains.pdfs[2].length);
      addInto(exitPdfByState[si], chains.pdfs[gm], prob);
      addInto(stage2TotalPdf, chains.pdfs[gm], prob);
    }

    for (var m = 1; m <= 2; m++) {
      var nxt = new Float64Array(numStates);
      for (var a = 0; a <= A; a++) {
        for (var b = 0; b <= B; b++) {
          if (a + b !== A + B) continue;
          for (var u = 0; u < 2; u++) {
            for (var f = 0; f < 2; f++) {
              for (var c = 0; c < 2; c++) {
                var p = state[sIdx(a, b, u, f, c)];
                if (p === 0) continue;

                var fEff, cEff;
                if (f === 1) {
                  if (optimal) {
                    if (DUAL_BELLMAN.pol1[DUAL_BELLMAN.idx1(a, b, u, c)] === 1) {
                      fEff = 0;
                      cEff = DUAL_BELLMAN.pol0[DUAL_BELLMAN.idx0(a, b, u)];
                    } else { fEff = 1; cEff = c; }
                  } else {
                    if ((c === 0 && a === 0) || (c === 1 && b === 0)) {
                      fEff = 0; cEff = a > 0 ? 0 : 1;
                    } else { fEff = 1; cEff = c; }
                  }
                } else {
                  fEff = 0;
                  cEff = optimal ? DUAL_BELLMAN.pol0[DUAL_BELLMAN.idx0(a, b, u)] : (a > 0 ? 0 : 1);
                }

                if (fEff === 1) {
                  var naF = Math.max(0, a - (cEff === 0 ? 1 : 0));
                  var nbF = Math.max(0, b - (cEff === 1 ? 1 : 0));
                  addExit(sIdx(naF, nbF, 0, 0, 0), m, p);
                } else if (u === 1) {
                  var na0 = Math.max(0, a - (cEff === 0 ? 1 : 0));
                  var nb0 = Math.max(0, b - (cEff === 1 ? 1 : 0));
                  var na1 = Math.max(0, a - (cEff === 1 ? 1 : 0));
                  var nb1 = Math.max(0, b - (cEff === 0 ? 1 : 0));
                  addExit(sIdx(na0, nb0, 0, 0, 0), m, p * 0.5);
                  addExit(sIdx(na1, nb1, 0, 1, cEff), m, p * 0.5);
                } else {
                  var na0b = Math.max(0, a - (cEff === 0 ? 1 : 0));
                  var nb0b = Math.max(0, b - (cEff === 1 ? 1 : 0));
                  var na1b = Math.max(0, a - (cEff === 1 ? 1 : 0));
                  var nb1b = Math.max(0, b - (cEff === 0 ? 1 : 0));
                  addExit(sIdx(na0b, nb0b, 0, 0, 0), m, p * 0.375);
                  addExit(sIdx(na1b, nb1b, 0, 1, cEff), m, p * 0.375);
                  nxt[sIdx(a, b, 1, 1, cEff)] += p * 0.25;
                }
              }
            }
          }
        }
      }
      state = nxt;
    }

    // Build remaining stage 4 models for each exit state (fresh pity 0, since we just pulled a 5★)
    var W = A + B;
    var freshChains = buildGoldChains('weapon', 0, 2 * W + 2, model);
    var exitKeys = Object.keys(exitPdfByState);
    var stage4Entries = [];
    for (var ei = 0; ei < exitKeys.length; ei++) {
      var si = Number(exitKeys[ei]);
      var exitPdf = exitPdfByState[si];
      // Decode si
      var aRem = Math.floor(si / strideA);
      var rem1 = si % strideA;
      var bRem = Math.floor(rem1 / strideB);
      var rem2 = rem1 % strideB;
      var uRem = Math.floor(rem2 / 4);
      var rem3 = rem2 % 4;
      var fRem = Math.floor(rem3 / 2);
      var cRem = rem3 % 2;

      var sub = runDualWeaponModel(aRem, bRem, 0, uRem, fRem, strategy, model, freshChains);
      // Note: if cRem mattered when fRem === 1, runDualWeaponModel starts with c0 = aRem > 0 ? 0 : 1,
      // which could differ from cRem if aRem>0 and bRem>0! So pass exact initStateDist!
      var initDist = new Float64Array((aRem + 1) * (bRem + 1) * 8);
      var subStrideA = (bRem + 1) * 8;
      initDist[aRem * subStrideA + bRem * 8 + uRem * 4 + fRem * 2 + cRem] = 1.0;
      sub = runDualWeaponModel(aRem, bRem, 0, uRem, fRem, strategy, model, freshChains, initDist);
      stage4Entries.push({
        exitPdf: exitPdf,
        subModel: sub,
        remTotal: aRem + bRem
      });
    }

    return {
      stage2TotalPdf: stage2TotalPdf,
      stage4Entries: stage4Entries
    };
  }

  // =========================================================================
  // Largest Remainder Rounding for 100-tile Wish Matrix
  // =========================================================================
  function roundTiles100(pS, pA, pB) {
    var probs = [Math.max(0, pS), Math.max(0, pA), Math.max(0, pB)];
    var sum = probs[0] + probs[1] + probs[2];
    if (sum <= 0) return [100, 0, 0];
    var scaled = probs.map(function (p) { return (p / sum) * 100; });
    var floors = scaled.map(function (v) { return Math.floor(v); });
    var rem = 100 - (floors[0] + floors[1] + floors[2]);
    var order = [0, 1, 2].sort(function (i, j) { return (scaled[j] - floors[j]) - (scaled[i] - floors[i]); });
    for (var k = 0; k < rem; k++) floors[order[k]] += 1;
    return floors;
  }

  // =========================================================================
  // Master Calculator Entrypoint
  // =========================================================================
  function calculate(rawInput) {
    var inp = rawInput || {};
    var primos = Math.max(0, Number(inp.primos) || 0);
    var fates = Math.max(0, Number(inp.fates) || 0);
    var futurePrimos = inp.planOn ? Math.max(0, Number(inp.futurePrimos) || 0) : 0;
    var futureFates = inp.planOn ? Math.max(0, Number(inp.futureFates) || 0) : 0;

    var charPity = Math.max(0, Math.min(89, Math.floor(Number(inp.charPity) || 0)));
    var charGuarantee = !!inp.charGuarantee;
    var crCounter = inp.crCounter === undefined ? 'stationary' : inp.crCounter;
    var charTarget = Math.max(0, Math.min(14, Math.floor(Number(inp.charTarget) || 0)));

    var weaponMode = inp.weaponMode === 'dual' ? 'dual' : 'single';
    var weaponPity = Math.max(0, Math.min(79, Math.floor(Number(inp.weaponPity) || 0)));
    var weaponGuarantee = !!inp.weaponGuarantee;
    var weaponFate = !!inp.weaponFate;
    var weaponTargetSingle = Math.max(0, Math.min(10, Math.floor(Number(inp.weaponTarget) || 0)));
    var weaponTargetA = Math.max(0, Math.min(5, Math.floor(Number(inp.weaponTargetA) || 0)));
    var weaponTargetB = Math.max(0, Math.min(5, Math.floor(Number(inp.weaponTargetB) || 0)));
    var dualStrategy = inp.dualStrategy === 'conventional' ? 'conventional' : 'optimal';

    var weaponTargetTotal = weaponMode === 'dual' ? (weaponTargetA + weaponTargetB) : weaponTargetSingle;

    var order = inp.order || 'interleave';
    if (order !== 'char_first' && order !== 'weapon_first' && order !== 'interleave') order = 'interleave';
    var model = inp.model === 'official' ? 'official' : 'community';
    var recycle = !!inp.recycle;

    // Raw budget calculations
    var totalCurrentPrimos = primos + fates * PRIMO_PER_PULL;
    var totalFuturePrimos = futurePrimos + futureFates * PRIMO_PER_PULL;
    var totalEquivPrimos = totalCurrentPrimos + totalFuturePrimos;
    var rawPulls = Math.floor(totalEquivPrimos / PRIMO_PER_PULL);
    var leftoverPrimos = Math.round(totalEquivPrimos - rawPulls * PRIMO_PER_PULL);

    // Build pool models
    var charModel = runCharModel(charTarget, charPity, charGuarantee, crCounter, model);
    var weaponModel = weaponMode === 'dual'
      ? runDualWeaponModel(weaponTargetA, weaponTargetB, weaponPity, weaponGuarantee, weaponFate, dualStrategy, model)
      : runSingleWeaponModel(weaponTargetSingle, weaponPity, weaponGuarantee, weaponFate, model);

    var charExp = expectedFromPdf(charModel.totalPdf);
    var weaponExp = expectedFromPdf(weaponModel.totalPdf);

    // Weighted average Starglitter rebate
    var rebateRate = 0;
    if (recycle) {
      if (charTarget > 0 && weaponTargetTotal > 0) {
        rebateRate = (charExp * REBATE_CHAR + weaponExp * REBATE_WEAPON) / Math.max(1e-9, charExp + weaponExp);
      } else if (charTarget > 0) {
        rebateRate = REBATE_CHAR;
      } else if (weaponTargetTotal > 0) {
        rebateRate = REBATE_WEAPON;
      }
    }

    var effPullsExact = rebateRate > 0 ? (rawPulls / (1 - rebateRate)) : rawPulls;
    var effPullsInt = Math.round(effPullsExact);
    var extraPullsFromRecycle = Math.max(0, effPullsExact - rawPulls);

    // Total completion PDF (invariant across pull orders!)
    var totalPdf;
    if (charTarget === 0 && weaponTargetTotal === 0) {
      totalPdf = new Float64Array([1.0]);
    } else if (charTarget === 0) {
      totalPdf = weaponModel.totalPdf;
    } else if (weaponTargetTotal === 0) {
      totalPdf = charModel.totalPdf;
    } else {
      totalPdf = convolve(charModel.totalPdf, weaponModel.totalPdf);
    }

    var totalCdf = buildCdf(totalPdf);
    var maxPulls = totalPdf.length - 1;
    var expectedTotalPulls = expectedFromPdf(totalPdf);
    var allProb = effPullsExact >= maxPulls ? 1.0 : cdfAt(totalCdf, effPullsExact);

    // Worst case pulls
    var worstCase = maxPulls;

    // Compute exact 2D Outcome Matrix & Per-Pool Completion Probabilities
    var matrix; // matrix[kc][kw] of dimensions (charTarget+1) x (weaponTargetTotal+1)
    var dualPairGrid = null; // In dual mode with charTarget === 0, also expose exact (gotA, gotB) matrix

    if (charTarget === 0 && weaponTargetTotal === 0) {
      matrix = [new Float64Array([1.0])];
    } else if (weaponTargetTotal === 0) {
      var cpOnly = charModel.copyProbs(effPullsInt);
      matrix = new Array(charTarget + 1);
      for (var kc0 = 0; kc0 <= charTarget; kc0++) {
        matrix[kc0] = new Float64Array([cpOnly[kc0]]);
      }
    } else if (charTarget === 0) {
      var wpOnly = weaponModel.copyProbs(effPullsInt);
      matrix = [wpOnly];
      if (weaponMode === 'dual') {
        dualPairGrid = weaponModel.pairProbs(effPullsInt);
      }
    } else {
      // Both pools active
      matrix = new Array(charTarget + 1);
      for (var r = 0; r <= charTarget; r++) matrix[r] = new Float64Array(weaponTargetTotal + 1);

      var B = Math.max(0, effPullsInt);
      if (order === 'char_first') {
        var cpCF = charModel.copyProbs(B);
        for (var kc1 = 0; kc1 < charTarget; kc1++) {
          matrix[kc1][0] += cpCF[kc1];
        }
        var cPdf = charModel.totalPdf;
        var maxNC = Math.min(B, cPdf.length - 1);
        for (var nc = 0; nc <= maxNC; nc++) {
          var pc = cPdf[nc];
          if (pc < 1e-14) continue;
          var wpRem = weaponModel.copyProbs(B - nc);
          for (var kw1 = 0; kw1 <= weaponTargetTotal; kw1++) {
            matrix[charTarget][kw1] += pc * wpRem[kw1];
          }
        }
      } else if (order === 'weapon_first') {
        var wpWF = weaponModel.copyProbs(B);
        for (var kw2 = 0; kw2 < weaponTargetTotal; kw2++) {
          matrix[0][kw2] += wpWF[kw2];
        }
        var wPdf = weaponModel.totalPdf;
        var maxNW = Math.min(B, wPdf.length - 1);
        for (var nw = 0; nw <= maxNW; nw++) {
          var pw = wPdf[nw];
          if (pw < 1e-14) continue;
          var cpRem = charModel.copyProbs(B - nw);
          for (var kc2 = 0; kc2 <= charTarget; kc2++) {
            matrix[kc2][weaponTargetTotal] += pw * cpRem[kc2];
          }
        }
      } else {
        // 'interleave' (先各抽一个):
        // Stage 1: Char 1st UP -> Stage 2: Weapon 1st copy -> Stage 3: Remaining Char -> Stage 4: Remaining Weapon
        var s1ByC = charModel.stage1ByCounter;
        var s1TotalPdf = new Float64Array(s1ByC[0].length);
        for (var ci = 0; ci < 4; ci++) addInto(s1TotalPdf, s1ByC[ci], 1);
        var s1Cdf = buildCdf(s1TotalPdf);

        // Stage 1 incomplete -> (0, 0)
        matrix[0][0] += Math.max(0, 1.0 - cdfAt(s1Cdf, B));

        // Stage 2 PDF
        var s2Info = weaponMode === 'dual'
          ? runDualInterleaveStages(weaponTargetA, weaponTargetB, weaponPity, weaponGuarantee, weaponFate, dualStrategy, model)
          : null;
        var s2TotalPdf = weaponMode === 'dual' ? s2Info.stage2TotalPdf : weaponModel.stage1Pdf;
        var s2Cdf = buildCdf(s2TotalPdf);

        // Stage 2 incomplete -> (1, 0) if charTarget >= 1 (if charTarget === 1, character is already done!)
        var maxN1 = Math.min(B, s1TotalPdf.length - 1);
        for (var n1 = 0; n1 <= maxN1; n1++) {
          var p1 = s1TotalPdf[n1];
          if (p1 < 1e-14) continue;
          var p2Unfin = Math.max(0, 1.0 - cdfAt(s2Cdf, B - n1));
          matrix[1][0] += p1 * p2Unfin;
        }

        // Stage 3: Remaining char copies (if charTarget > 1)
        if (charTarget > 1) {
          var remCharCount = charTarget - 1;
          var freshCharChains = buildGoldChains('char', 0, 2 * remCharCount + 2, model);
          var remCharModels = [
            runCharModel(remCharCount, 0, false, 0, model, freshCharChains),
            runCharModel(remCharCount, 0, false, 1, model, freshCharChains),
            runCharModel(remCharCount, 0, false, 2, model, freshCharChains),
            runCharModel(remCharCount, 0, false, 3, model, freshCharChains)
          ];

          for (var cExit = 0; cExit < 4; cExit++) {
            var s1AndS2Pdf = convolve(s1ByC[cExit], s2TotalPdf);
            var maxT12 = Math.min(B, s1AndS2Pdf.length - 1);
            var rm = remCharModels[cExit];
            for (var t12 = 0; t12 <= maxT12; t12++) {
              var pt = s1AndS2Pdf[t12];
              if (pt < 1e-14) continue;
              var remCProbs = rm.copyProbs(B - t12);
              for (var kr = 0; kr < remCharCount; kr++) {
                matrix[1 + kr][1] += pt * remCProbs[kr];
              }
            }
          }
        }

        // Stage 4: Char finished + Weapon 1st copy finished -> remaining weapon copies
        if (weaponMode === 'single') {
          if (weaponTargetSingle === 1) {
            // Already finished weapon at stage 2! Whenever charTotal + s2 <= B, (charTarget, 1)
            var done1Pdf = convolve(charModel.totalPdf, s2TotalPdf);
            var done1Cdf = buildCdf(done1Pdf);
            matrix[charTarget][1] += cdfAt(done1Cdf, B);
          } else {
            var remW = weaponTargetSingle - 1;
            var freshWChains = buildGoldChains('weapon', 0, 2 * remW + 2, model);
            var remWModel = runSingleWeaponModel(remW, 0, false, false, model, freshWChains);
            var t123Pdf = convolve(charModel.totalPdf, s2TotalPdf);
            var maxT123 = Math.min(B, t123Pdf.length - 1);
            for (var t123 = 0; t123 <= maxT123; t123++) {
              var p123 = t123Pdf[t123];
              if (p123 < 1e-14) continue;
              var remWProbs = remWModel.copyProbs(B - t123);
              for (var kwr = 0; kwr <= remW; kwr++) {
                matrix[charTarget][1 + kwr] += p123 * remWProbs[kwr];
              }
            }
          }
        } else {
          // Dual-UP weapon stage 4 from exact exit states
          for (var ei = 0; ei < s2Info.stage4Entries.length; ei++) {
            var entry = s2Info.stage4Entries[ei];
            var entryPdf = convolve(charModel.totalPdf, entry.exitPdf);
            if (entry.remTotal === 0) {
              var entryCdf = buildCdf(entryPdf);
              matrix[charTarget][1] += cdfAt(entryCdf, B);
            } else {
              var maxTE = Math.min(B, entryPdf.length - 1);
              for (var te = 0; te <= maxTE; te++) {
                var pte = entryPdf[te];
                if (pte < 1e-14) continue;
                var subProbs = entry.subModel.copyProbs(B - te);
                for (var kws = 0; kws <= entry.remTotal; kws++) {
                  matrix[charTarget][1 + kws] += pte * subProbs[kws];
                }
              }
            }
          }
        }
      }
    }

    // Per-pool marginal completion probabilities (at exact current budget & pull order)
    var charPoolProb = 0;
    for (var kwm = 0; kwm <= weaponTargetTotal; kwm++) {
      charPoolProb += matrix[charTarget][kwm];
    }
    var weaponPoolProb = 0;
    for (var kcm = 0; kcm <= charTarget; kcm++) {
      weaponPoolProb += matrix[kcm][weaponTargetTotal];
    }

    // Independent pool completion probabilities (if you spent all budget on that pool alone)
    var charSoloProb = charTarget === 0 ? 1 : cdfAt(buildCdf(charModel.totalPdf), effPullsExact);
    var weaponSoloProb = weaponTargetTotal === 0 ? 1 : cdfAt(buildCdf(weaponModel.totalPdf), effPullsExact);

    // Hero 3-tier breakdown from exact matrix
    var pS = 0, pA = 0, pB = 0;
    for (var kc = 0; kc <= charTarget; kc++) {
      for (var kw = 0; kw <= weaponTargetTotal; kw++) {
        var cellP = matrix[kc][kw];
        var missing = (charTarget - kc) + (weaponTargetTotal - kw);
        if (missing === 0) pS += cellP;
        else if (missing === 1) pA += cellP;
        else pB += cellP;
      }
    }

    // Align pS smoothly with interpolated allProb when continuous budget falls between ints,
    // while keeping matrix probabilities intact for discrete budget `effPullsInt`.
    var tiles = roundTiles100(allProb, pA, Math.max(0, 1 - allProb - pA));

    // Milestones
    var milestoneLevels = [0.50, 0.75, 0.90, 0.95, 0.99];
    var milestones = milestoneLevels.map(function (q) {
      var neededPulls = quantileFromCdf(totalCdf, q);
      var diffPulls = Math.max(0, Math.ceil(neededPulls - effPullsExact));
      var extraPrimos = Math.max(0, Math.ceil((neededPulls - effPullsExact) * (1 - rebateRate) * PRIMO_PER_PULL));
      var surplusPulls = Math.max(0, Math.floor(effPullsExact - neededPulls));
      return {
        q: q,
        pulls: neededPulls,
        primos: neededPulls * PRIMO_PER_PULL,
        met: effPullsExact >= neededPulls,
        diffPulls: diffPulls,
        extraPrimos: extraPrimos,
        surplusPulls: surplusPulls
      };
    });

    // Conditional Remaining Budget Table (only successful runs <= effPullsExact)
    var remaining = null;
    var capN = Math.min(totalPdf.length - 1, Math.floor(effPullsExact));
    if (allProb > 1e-6 && (charTarget > 0 || weaponTargetTotal > 0)) {
      var condPdf = new Float64Array(capN + 1);
      var condSum = 0;
      for (var ci2 = 0; ci2 <= capN; ci2++) {
        condSum += totalPdf[ci2];
      }
      if (condSum > 1e-9) {
        var meanSpent = 0;
        var condCdf = new Float64Array(capN + 1);
        var acc = 0;
        for (var ci3 = 0; ci3 <= capN; ci3++) {
          condPdf[ci3] = totalPdf[ci3] / condSum;
          acc += condPdf[ci3];
          condCdf[ci3] = acc;
          meanSpent += ci3 * condPdf[ci3];
        }
        var p10Spent = quantileFromCdf(condCdf, 0.10);
        var p50Spent = quantileFromCdf(condCdf, 0.50);
        var p90Spent = quantileFromCdf(condCdf, 0.90);

        function remPrimos(spent) {
          var rawUsed = spent * (1 - rebateRate);
          return Math.max(0, Math.round((rawPulls - rawUsed) * PRIMO_PER_PULL + leftoverPrimos));
        }

        remaining = {
          mean: { spent: meanSpent, remainingPrimos: remPrimos(meanSpent) },
          p10: { spent: p10Spent, remainingPrimos: remPrimos(p10Spent) },
          p50: { spent: p50Spent, remainingPrimos: remPrimos(p50Spent) },
          p90: { spent: p90Spent, remainingPrimos: remPrimos(p90Spent) }
        };
      }
    }

    // Dual-UP comparison (how many pulls saved vs conventional)
    var dualComparison = null;
    if (weaponMode === 'dual' && (weaponTargetA > 0 || weaponTargetB > 0)) {
      var optModel = dualStrategy === 'optimal' ? weaponModel : runDualWeaponModel(weaponTargetA, weaponTargetB, weaponPity, weaponGuarantee, weaponFate, 'optimal', model);
      var convModel = dualStrategy === 'conventional' ? weaponModel : runDualWeaponModel(weaponTargetA, weaponTargetB, weaponPity, weaponGuarantee, weaponFate, 'conventional', model);
      var optExp = expectedFromPdf(optModel.totalPdf);
      var convExp = expectedFromPdf(convModel.totalPdf);
      dualComparison = {
        optimalExp: optExp,
        conventionalExp: convExp,
        savedPulls: Math.max(0, convExp - optExp),
        advice: getDualOptimalAdvice(weaponTargetA, weaponTargetB, weaponGuarantee, weaponFate, 0)
      };
    }

    return {
      input: {
        primos: primos,
        fates: fates,
        futurePrimos: futurePrimos,
        futureFates: futureFates,
        charPity: charPity,
        charGuarantee: charGuarantee,
        crCounter: crCounter,
        charTarget: charTarget,
        weaponMode: weaponMode,
        weaponPity: weaponPity,
        weaponGuarantee: weaponGuarantee,
        weaponFate: weaponFate,
        weaponTarget: weaponTargetSingle,
        weaponTargetA: weaponTargetA,
        weaponTargetB: weaponTargetB,
        weaponTargetTotal: weaponTargetTotal,
        dualStrategy: dualStrategy,
        order: order,
        model: model,
        recycle: recycle
      },
      budget: {
        totalEquivPrimos: totalEquivPrimos,
        rawPulls: rawPulls,
        leftoverPrimos: leftoverPrimos,
        rebateRate: rebateRate,
        effPullsExact: effPullsExact,
        effPullsInt: effPullsInt,
        extraPullsFromRecycle: extraPullsFromRecycle
      },
      summary: {
        allProb: allProb,
        pS: pS,
        pA: pA,
        pB: pB,
        tiles: tiles,
        charPoolProb: charPoolProb,
        weaponPoolProb: weaponPoolProb,
        charSoloProb: charSoloProb,
        weaponSoloProb: weaponSoloProb,
        expectedPulls: expectedTotalPulls,
        charExpectedPulls: charExp,
        weaponExpectedPulls: weaponExp,
        worstCase: worstCase,
        maxPulls: maxPulls
      },
      totalPdf: totalPdf,
      totalCdf: totalCdf,
      milestones: milestones,
      remaining: remaining,
      matrix: matrix,
      dualPairGrid: dualPairGrid,
      dualComparison: dualComparison
    };
  }

  // =========================================================================
  // Reference Quantile Tables (Figure 1 + Character Counter Table + Weapon Table)
  // =========================================================================
  var TABLE_QUANTILES = [0.10, 0.25, 0.50, 0.75, 0.90, 0.95, 0.99];

  function extractRow(pdf, label, meta) {
    var cdf = buildCdf(pdf);
    var quantiles = TABLE_QUANTILES.map(function (q) { return quantileFromCdf(cdf, q); });
    return {
      label: label,
      quantiles: quantiles,
      expected: expectedFromPdf(pdf),
      meta: meta || {}
    };
  }

  function generateReferenceTables(model) {
    var m = model === 'official' ? 'official' : 'community';

    // Precompute character distributions C0..C6 (1..7 copies) for stationary & c=0..3
    var charFreshChains = buildGoldChains('char', 0, 16, m);
    var weaponFreshChains = buildGoldChains('weapon', 0, 23, m);

    var charModelsStat = [];
    for (var n = 0; n <= 6; n++) {
      charModelsStat.push(runCharModel(n + 1, 0, false, 'stationary', m, charFreshChains).totalPdf);
    }

    var weaponSinglePdfs = [new Float64Array([1.0])];
    for (var r = 1; r <= 5; r++) {
      weaponSinglePdfs.push(runSingleWeaponModel(r, 0, false, false, m, weaponFreshChains).totalPdf);
    }

    // Part 1: Comprehensive N命M精 (stationary CR), grouped by M = 0..5
    var comprehensive = {};
    for (var M = 0; M <= 5; M++) {
      var rows = [];
      for (var N = 0; N <= 6; N++) {
        var joint = M === 0 ? charModelsStat[N] : convolve(charModelsStat[N], weaponSinglePdfs[M]);
        rows.push(extractRow(joint, N + '命' + M + '精', { charTarget: N + 1, weaponTarget: M, weaponMode: 'single' }));
      }
      comprehensive[M] = rows;
    }

    // Part 2: Character Pool by CR counter ('stationary', 0, 1, 2, 3) and guarantee (false, true)
    var charByCounter = {};
    var crKeys = ['stationary', 0, 1, 2, 3];
    for (var ci = 0; ci < crKeys.length; ci++) {
      var cr = crKeys[ci];
      charByCounter[cr] = { noGuarantee: [], guarantee: [] };
      for (var N2 = 0; N2 <= 6; N2++) {
        var pNoG = runCharModel(N2 + 1, 0, false, cr, m, charFreshChains).totalPdf;
        var pG = runCharModel(N2 + 1, 0, true, cr, m, charFreshChains).totalPdf;
        charByCounter[cr].noGuarantee.push(extractRow(pNoG, N2 + '命 (小保底)', { charTarget: N2 + 1, crCounter: cr, charGuarantee: false }));
        charByCounter[cr].guarantee.push(extractRow(pG, N2 + '命 (大保底)', { charTarget: N2 + 1, crCounter: cr, charGuarantee: true }));
      }
    }

    // Part 3: Weapon Pool (Single M=1..5 + Dual-UP N+N Optimal vs Conventional)
    var weaponSingleRows = [];
    for (var M2 = 1; M2 <= 5; M2++) {
      weaponSingleRows.push(extractRow(weaponSinglePdfs[M2], M2 + '精 (单定轨)', { charTarget: 0, weaponMode: 'single', weaponTarget: M2 }));
    }

    var weaponDualOptimalRows = [];
    var weaponDualConvRows = [];
    for (var dn = 1; dn <= 5; dn++) {
      var optPdf = runDualWeaponModel(dn, dn, 0, false, false, 'optimal', m, weaponFreshChains).totalPdf;
      var convPdf = runDualWeaponModel(dn, dn, 0, false, false, 'conventional', m, weaponFreshChains).totalPdf;
      var optRow = extractRow(optPdf, dn + '+' + dn + ' 最优策略', { charTarget: 0, weaponMode: 'dual', weaponTargetA: dn, weaponTargetB: dn, dualStrategy: 'optimal' });
      var convRow = extractRow(convPdf, dn + '+' + dn + ' 常规策略', { charTarget: 0, weaponMode: 'dual', weaponTargetA: dn, weaponTargetB: dn, dualStrategy: 'conventional' });
      optRow.savedVsConv = convRow.expected - optRow.expected;
      weaponDualOptimalRows.push(optRow);
      weaponDualConvRows.push(convRow);
    }

    return {
      quantiles: TABLE_QUANTILES,
      comprehensive: comprehensive,
      charByCounter: charByCounter,
      weaponSingle: weaponSingleRows,
      weaponDualOptimal: weaponDualOptimalRows,
      weaponDualConventional: weaponDualConvRows
    };
  }

  return {
    PRIMO_PER_PULL: PRIMO_PER_PULL,
    REBATE_CHAR: REBATE_CHAR,
    REBATE_WEAPON: REBATE_WEAPON,
    CR_STATIONARY: CR_STATIONARY,
    charRate: charRate,
    weaponRate: weaponRate,
    getNextPullRate: getNextPullRate,
    getDualOptimalAdvice: getDualOptimalAdvice,
    calculate: calculate,
    generateReferenceTables: generateReferenceTables
  };
});
