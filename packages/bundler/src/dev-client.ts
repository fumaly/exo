/**
 * The browser-side development client. Served at /__jango/dev-client.js.
 * Receives reload and error-overlay messages over a WebSocket.
 */
export const DEV_CLIENT_SCRIPT = `
(function () {
  'use strict';
  var protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  var ws = new WebSocket(protocol + '//' + location.host + '/__jango/dev');
  var overlay = null;

  ws.onopen = function () {
    console.log('[jango] dev client connected');
  };

  ws.onmessage = function (event) {
    var message;
    try { message = JSON.parse(event.data); } catch (err) { return; }
    if (message.type === 'reload') {
      location.reload();
      return;
    }
    if (message.type === 'css') {
      // CSS-only rebuild: refresh stylesheets without dropping state.
      var links = document.querySelectorAll('link[rel="stylesheet"]');
      for (var i = 0; i < links.length; i++) {
        var link = links[i];
        var base = link.href.split('?')[0];
        link.href = base + '?jango=' + Date.now();
      }
      hideError();
      return;
    }
    if (message.type === 'error') {
      showError(message.errors || [String(message.message || 'Build failed')]);
    }
  };

  ws.onclose = function () {
    // The dev server restarted; retry and reload when it comes back.
    setTimeout(function () { location.reload(); }, 1500);
  };

  function showError(errors) {
    if (overlay === null) {
      overlay = document.createElement('div');
      overlay.style.cssText =
        'position:fixed;z-index:2147483647;inset:0;background:rgba(11,13,16,0.94);color:#e7ebf0;' +
        'font:13px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;overflow:auto;padding:32px;';
      var bar = document.createElement('div');
      bar.style.cssText =
        'display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;position:sticky;top:-32px;background:rgba(11,13,16,0.94);padding:8px 0;';
      var title = document.createElement('strong');
      title.style.cssText = 'font-size:15px;color:#f5b544;';
      title.textContent = 'jango build error';
      var close = document.createElement('button');
      close.textContent = 'Dismiss';
      close.style.cssText =
        'background:#f5b544;border:none;border-radius:6px;padding:6px 12px;cursor:pointer;font-weight:600;color:#0b0d10;';
      close.onclick = function () { hideError(); };
      bar.appendChild(title);
      bar.appendChild(close);
      overlay.appendChild(bar);
      var body = document.createElement('div');
      body.style.cssText = 'white-space:pre-wrap;display:flex;flex-direction:column;gap:24px;';
      overlay.appendChild(body);
      overlay.__body = body;
      document.body.appendChild(overlay);
    }
    var body = overlay.__body;
    body.innerHTML = '';
    errors.forEach(function (text) {
      var pre = document.createElement('pre');
      pre.style.cssText = 'margin:0;white-space:pre-wrap;word-break:break-word;';
      pre.textContent = text;
      body.appendChild(pre);
    });
  }

  function hideError() {
    if (overlay !== null && overlay.parentNode !== null) {
      overlay.parentNode.removeChild(overlay);
      overlay = null;
    }
  }
})();
`;
