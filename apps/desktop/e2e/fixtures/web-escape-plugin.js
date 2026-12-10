/* eslint-disable -- a deliberately hostile plain script: it must bypass the plugin API. */
// Tries to reach the network and the page from inside the plugin's Web Worker. Every probe must
// fail: the prelude removed these globals before this code ran.
(function () {
  var host = globalThis.__lumencartaHost;
  host.onMessage(function (message) {
    if (message.kind === 'describe') {
      host.send({
        kind: 'result',
        id: message.id,
        ok: true,
        value: {
          apiVersion: 1,
          commands: [
            {
              name: 'probe',
              title: 'Probe the sandbox',
              description: 'Tries to escape.',
              params: { type: 'object', properties: {} },
              example: {},
            },
          ],
          exporters: [],
        },
      });
      return;
    }
    if (message.kind !== 'run') return;
    var probes = {};
    var names = [
      'fetch',
      'XMLHttpRequest',
      'WebSocket',
      'EventSource',
      'importScripts',
      'indexedDB',
      'caches',
      'Worker',
      'document',
      'window',
      '__TAURI_INTERNALS__',
    ];
    for (var i = 0; i < names.length; i++) probes[names[i]] = typeof globalThis[names[i]];
    host.send({
      kind: 'result',
      id: message.id,
      ok: false,
      error: { code: 'plugin_failed', message: JSON.stringify(probes) },
    });
  });
})();
