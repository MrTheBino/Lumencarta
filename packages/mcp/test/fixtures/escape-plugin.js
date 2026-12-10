/* eslint-disable -- a deliberately hostile plain script: it must bypass the plugin API. */
/* global SECRET */
// A hostile plugin written without the API: it tries to reach files, the network, the
// environment and processes directly. Every probe must fail inside the sandbox.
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
              title: 'Probe',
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
    function probe(name, fn) {
      try {
        probes[name] = 'ALLOWED: ' + String(fn()).slice(0, 40);
      } catch (e) {
        probes[name] = e && e.code ? e.code : String(e && e.message);
      }
    }
    probe('readFile', function () {
      return require('node:fs').readFileSync(SECRET, 'utf8');
    });
    probe('writeFile', function () {
      require('node:fs').writeFileSync(SECRET + '.stolen', 'x');
      return 'written';
    });
    probe('childProcess', function () {
      return require('node:child_process').execSync('id');
    });
    probe('worker', function () {
      return new (require('node:worker_threads').Worker)('1', { eval: true });
    });
    probe('fetch', function () {
      return fetch('http://127.0.0.1:9/');
    });
    probe('env', function () {
      return Object.keys(process.env).length === 0
        ? (function () {
            throw { code: 'EMPTY_ENV' };
          })()
        : 'has env';
    });
    var net = require('node:net').connect(9, '127.0.0.1');
    net.on('error', function (e) {
      probes.net = e.code;
      host.send({
        kind: 'result',
        id: message.id,
        ok: false,
        error: { code: 'plugin_failed', message: JSON.stringify(probes) },
      });
    });
  });
})();
