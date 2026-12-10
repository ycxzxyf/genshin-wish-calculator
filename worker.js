var engineLoaded = false;
try {
  importScripts('./engine.js');
  engineLoaded = typeof self.GenshinEngine !== 'undefined';
} catch (err) {
  engineLoaded = false;
}

self.onmessage = function (e) {
  var msg = e.data || {};
  if (!engineLoaded || !self.GenshinEngine) {
    self.postMessage({ id: msg.id, ok: false, error: 'Engine not loaded in worker' });
    return;
  }
  try {
    var result = self.GenshinEngine.calculate(msg.input);
    self.postMessage({ id: msg.id, ok: true, result: result });
  } catch (err) {
    self.postMessage({ id: msg.id, ok: false, error: err && err.message ? err.message : String(err) });
  }
};
