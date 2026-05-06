(function () {
  'use strict';

  const params = new URLSearchParams(location.search);
  let roomId = params.get('room');
  const role  = params.get('role') || 'host';

  // Auto-create room for host with no room param
  if (!roomId) {
    roomId = Math.random().toString(36).slice(2, 8).toUpperCase();
    history.replaceState(null, '', `${location.pathname}?room=${roomId}&role=host`);
  }

  // Keys this player sends (their own controls)
  const MY_KEYS = role === 'host'
    ? new Set([87, 65, 83, 68])   // W A S D  → Fireboy
    : new Set([37, 38, 39, 40]);  // ← ↑ → ↓  → Watergirl

  const KEY_INFO = {
    87: { code: 'KeyW',       key: 'w'          },
    65: { code: 'KeyA',       key: 'a'          },
    83: { code: 'KeyS',       key: 's'          },
    68: { code: 'KeyD',       key: 'd'          },
    37: { code: 'ArrowLeft',  key: 'ArrowLeft'  },
    38: { code: 'ArrowUp',    key: 'ArrowUp'    },
    39: { code: 'ArrowRight', key: 'ArrowRight' },
    40: { code: 'ArrowDown',  key: 'ArrowDown'  },
  };

  // ---- Overlay ----
  const css = (el, styles) => Object.assign(el.style, styles);

  const overlay = document.createElement('div');
  css(overlay, {
    position: 'fixed', inset: '0', zIndex: '9999',
    background: 'rgba(0,0,0,0.88)',
    display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center',
    fontFamily: 'Arial, sans-serif', color: '#fff', gap: '20px',
  });

  const title = document.createElement('h2');
  css(title, { margin: '0', fontSize: '26px' });
  title.textContent = role === 'host'
    ? '🔥 Fireboy & Watergirl — Online'
    : '💧 Fireboy & Watergirl — Online';

  const statusEl = document.createElement('p');
  css(statusEl, { margin: '0', fontSize: '18px', opacity: '0.8' });

  const roleEl = document.createElement('p');
  css(roleEl, { margin: '0', fontSize: '14px', opacity: '0.55' });
  roleEl.textContent = role === 'host'
    ? 'Sen Fireboy\'sun  →  WASD tuşları'
    : 'Sen Watergirl\'sin  →  Ok tuşları (← ↑ → ↓)';

  // Invite section (host only)
  const inviteWrap = document.createElement('div');
  inviteWrap.style.display = role === 'host' ? 'flex' : 'none';
  css(inviteWrap, { flexDirection: 'column', alignItems: 'center', gap: '10px' });

  const inviteLabel = document.createElement('p');
  css(inviteLabel, { margin: '0', fontSize: '15px', opacity: '0.75' });
  inviteLabel.textContent = 'Arkadaşına şu linki gönder:';

  const linkRow = document.createElement('div');
  css(linkRow, { display: 'flex', gap: '8px', alignItems: 'center' });

  const linkInput = document.createElement('input');
  linkInput.readOnly = true;
  css(linkInput, {
    padding: '9px 14px', fontSize: '13px', borderRadius: '6px',
    border: 'none', width: '400px', maxWidth: '80vw',
    background: '#f0f0f0', color: '#222', cursor: 'text',
  });

  const guestUrl = `${location.origin}${location.pathname}?room=${roomId}&role=guest`;
  linkInput.value = guestUrl;

  const copyBtn = document.createElement('button');
  copyBtn.textContent = 'Kopyala';
  css(copyBtn, {
    padding: '9px 16px', fontSize: '13px', borderRadius: '6px',
    border: 'none', background: '#e25822', color: '#fff',
    cursor: 'pointer', fontWeight: 'bold', whiteSpace: 'nowrap',
  });
  copyBtn.onclick = () => {
    navigator.clipboard.writeText(guestUrl).then(() => {
      copyBtn.textContent = '✓ Kopyalandı!';
      setTimeout(() => { copyBtn.textContent = 'Kopyala'; }, 2000);
    });
  };

  linkRow.appendChild(linkInput);
  linkRow.appendChild(copyBtn);
  inviteWrap.appendChild(inviteLabel);
  inviteWrap.appendChild(linkRow);

  overlay.appendChild(title);
  overlay.appendChild(statusEl);
  overlay.appendChild(inviteWrap);
  overlay.appendChild(roleEl);
  document.body.appendChild(overlay);

  // ---- WebSocket ----
  let ws;
  let connected = false;
  let synthetic = false; // guard against re-forwarding synthetic events

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${location.host}/ws?room=${roomId}&role=${role}`);

    ws.addEventListener('open', () => {
      statusEl.textContent = role === 'host'
        ? 'Arkadaşın bağlanması bekleniyor…'
        : 'Bağlantı kuruluyor…';
    });

    ws.addEventListener('message', (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }

      switch (msg.type) {
        case 'waiting':
          statusEl.textContent = role === 'host'
            ? 'Arkadaşın bağlanması bekleniyor…'
            : 'Host bağlantısı bekleniyor…';
          break;

        case 'peer_connected':
          connected = true;
          statusEl.textContent = '✓ Bağlandı! Başlıyoruz…';
          setTimeout(() => { overlay.style.display = 'none'; }, 900);
          break;

        case 'peer_disconnected':
          connected = false;
          overlay.style.display = 'flex';
          statusEl.textContent = 'Arkadaşın bağlantısı kesildi, yeniden bağlanması bekleniyor…';
          break;

        case 'keydown':
          injectKey('keydown', msg.keyCode);
          break;

        case 'keyup':
          injectKey('keyup', msg.keyCode);
          break;

        case 'mousedown':
          injectMouse(msg.nx, msg.ny);
          break;
      }
    });

    ws.addEventListener('close', () => {
      connected = false;
      if (overlay.style.display === 'none') {
        overlay.style.display = 'flex';
        statusEl.textContent = 'Sunucuya yeniden bağlanılıyor…';
      }
      setTimeout(connect, 3000);
    });

    ws.addEventListener('error', () => {}); // close event handles reconnect
  }

  connect();

  // ---- Inject helpers ----
  function injectKey(type, keyCode) {
    const info = KEY_INFO[keyCode] || { code: '', key: '' };
    synthetic = true;
    window.dispatchEvent(new KeyboardEvent(type, {
      keyCode, which: keyCode,
      code: info.code, key: info.key,
      bubbles: true, cancelable: true,
    }));
    synthetic = false;
  }

  function getCanvas() {
    return document.querySelector('#container canvas') || document.querySelector('canvas');
  }

  function injectMouse(nx, ny) {
    const canvas = getCanvas();
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    const x = r.left + nx * r.width;
    const y = r.top  + ny * r.height;
    synthetic = true;
    ['mousedown', 'mouseup', 'click'].forEach(t => {
      canvas.dispatchEvent(new MouseEvent(t, {
        clientX: x, clientY: y, bubbles: true, cancelable: true,
      }));
    });
    synthetic = false;
  }

  // ---- Outgoing key events ----
  window.addEventListener('keydown', (e) => {
    if (synthetic || !connected) return;
    if (MY_KEYS.has(e.keyCode)) ws.send(JSON.stringify({ type: 'keydown', keyCode: e.keyCode }));
  }, true);

  window.addEventListener('keyup', (e) => {
    if (synthetic || !connected) return;
    if (MY_KEYS.has(e.keyCode)) ws.send(JSON.stringify({ type: 'keyup', keyCode: e.keyCode }));
  }, true);

  // ---- Outgoing mouse clicks ----
  document.addEventListener('mousedown', (e) => {
    if (synthetic || !connected || !e.isTrusted) return;
    const canvas = getCanvas();
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width;
    const ny = (e.clientY - r.top)  / r.height;
    ws.send(JSON.stringify({ type: 'mousedown', nx, ny }));
  }, true);

})();
