/*
 * THE TREASURE VOYAGE — shared helpers
 * (artwork, sound, effects, Firebase init, ranking maths, final screen)
 */
(function () {
  'use strict';
  const TV = (window.TV = window.TV || {});

  TV.TOTAL = 10;       // islands
  TV.REWARD = 50;      // gold per treasure
  TV.offset = 0;       // server clock offset (ms)
  TV.connected = true;
  TV.now = () => Date.now() + TV.offset;

  TV.PALETTE = [
    { hex: '#c0392b', name: 'Red Captains' },
    { hex: '#2f6fc0', name: 'Blue Pirates' },
    { hex: '#2e8b3d', name: 'Green Sailors' },
    { hex: '#7b3fb0', name: 'Purple Explorers' },
    { hex: '#e67e22', name: 'Orange Navigators' },
    { hex: '#e75fa0', name: 'Pink Buccaneers' },
    { hex: '#f2c12e', name: 'Yellow Voyagers' },
    { hex: '#17a2a2', name: 'Teal Mariners' },
    { hex: '#d5dde0', name: 'Silver Skippers' },
    { hex: '#3b4650', name: 'Black Pearls' }
  ];
  TV.PRAISE = ['Excellent work!', 'Brilliant sailors!', 'Well done, team!', 'Amazing teamwork!', 'Great job!'];
  TV.SOFT = ['Keep sailing!', 'Great effort! Try the next island.', 'Your next treasure is waiting!', "Don’t give up!"];

  // ------------------------------------------------------------ utils
  TV.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  TV.sec = (ms) => (ms / 1000).toFixed(1) + 's';
  TV.ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };
  TV.toast = function (msg, ms) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), ms || 2800);
  };
  TV.byOrder = (teams) => Object.keys(teams || {}).sort((a, b) => (teams[a].order || 0) - (teams[b].order || 0));

  // ------------------------------------------------------------ artwork (inline SVG)
  TV.ship = function (color) {
    const c = color || '#2f6fc0';
    return `<svg class="ship-svg" viewBox="0 0 130 100" aria-hidden="true">
      <path d="M4 91 q13 -7 26 0 t26 0 t26 0 t26 0 t26 0" fill="none" stroke="#8fc3d6" stroke-width="3" stroke-linecap="round" opacity=".85"/>
      <rect x="62" y="8" width="4" height="60" rx="1.5" fill="#392718"/>
      <path d="M64 6 L90 14 L64 22 Z" fill="${c}" stroke="#392718" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M58 20 Q36 27 16 22 L16 58 Q36 64 58 58 Z" fill="${c}" stroke="#392718" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M70 28 Q88 32 102 28 L102 58 Q86 62 70 58 Z" fill="${c}" stroke="#392718" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M23 29 V52" stroke="#fff" stroke-opacity=".4" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M8 66 H112 L124 58 L106 85 Q62 96 26 85 Z" fill="#9a6a3a" stroke="#392718" stroke-width="3" stroke-linejoin="round"/>
      <path d="M12 72 H108" stroke="#6b4423" stroke-width="2.2"/>
      <circle cx="38" cy="77" r="2.6" fill="#392718"/><circle cx="62" cy="79" r="2.6" fill="#392718"/><circle cx="86" cy="77" r="2.6" fill="#392718"/>
    </svg>`;
  };
  TV.shipBox = (color, extra) => `<div class="shipbox ${extra || ''}">${TV.ship(color)}</div>`;

  TV.chest = function (open) {
    return `<svg class="chest ${open ? 'open' : ''}" viewBox="0 0 120 100" aria-hidden="true">
      <g class="rays" opacity="0"><g stroke="#ffe27a" stroke-width="5" stroke-linecap="round" opacity=".8">
        <path d="M60 50 L60 4"/><path d="M60 50 L98 14"/><path d="M60 50 L22 14"/><path d="M60 50 L112 40"/><path d="M60 50 L8 40"/></g></g>
      <rect x="12" y="52" width="96" height="42" rx="7" fill="#79532F" stroke="#392718" stroke-width="3.5"/>
      <rect x="12" y="68" width="96" height="6" fill="#EBC34F" stroke="#392718" stroke-width="2"/>
      <rect x="22" y="52" width="8" height="42" fill="#EBC34F" stroke="#392718" stroke-width="2"/>
      <rect x="90" y="52" width="8" height="42" fill="#EBC34F" stroke="#392718" stroke-width="2"/>
      <g class="pile"><ellipse cx="60" cy="53" rx="44" ry="9" fill="#f0c443" stroke="#b88416" stroke-width="2"/>
        <circle cx="38" cy="48" r="8" fill="#ffe27a" stroke="#b88416" stroke-width="2"/><circle cx="60" cy="43" r="9" fill="#ffe27a" stroke="#b88416" stroke-width="2"/>
        <circle cx="82" cy="48" r="8" fill="#ffe27a" stroke="#b88416" stroke-width="2"/><circle cx="50" cy="52" r="7" fill="#f7d35a" stroke="#b88416" stroke-width="2"/><circle cx="72" cy="52" r="7" fill="#f7d35a" stroke="#b88416" stroke-width="2"/></g>
      <g class="lid"><path d="M12 52 Q12 18 60 18 Q108 18 108 52 Z" fill="#8f6236" stroke="#392718" stroke-width="3.5"/>
        <path d="M22 52 Q22 26 30 22 L30 52Z M90 52 L90 22 Q98 26 98 52Z" fill="#EBC34F" stroke="#392718" stroke-width="2"/>
        <rect x="52" y="44" width="16" height="16" rx="3" fill="#EBC34F" stroke="#392718" stroke-width="2.5"/><circle cx="60" cy="52" r="2.6" fill="#392718"/></g>
    </svg>`;
  };

  TV.island = function (n, last) {
    const palm = `<path d="M52 38 Q56 22 62 12" fill="none" stroke="#6b4423" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M62 12 q-16 -4 -26 6 M62 12 q-3 -14 -18 -14 M62 12 q12 -10 26 -4 M62 12 q16 2 22 14 M62 12 q4 12 18 14" fill="none" stroke="#2e7d3a" stroke-width="3.2" stroke-linecap="round"/>`;
    const chest = `<g transform="translate(60 0) scale(.5)"><rect x="12" y="52" width="96" height="42" rx="7" fill="#79532F" stroke="#392718" stroke-width="5"/><rect x="12" y="68" width="96" height="8" fill="#EBC34F" stroke="#392718" stroke-width="3"/><path d="M12 52 Q12 18 60 18 Q108 18 108 52 Z" fill="#8f6236" stroke="#392718" stroke-width="5"/><rect x="50" y="42" width="20" height="20" rx="4" fill="#EBC34F" stroke="#392718" stroke-width="3.5"/></g>`;
    return `<svg viewBox="0 0 110 80" aria-hidden="true">
      <path class="sand" d="M7 56 Q2 38 22 33 Q30 20 52 26 Q76 18 90 36 Q106 44 98 58 Q80 70 50 68 Q20 70 7 56Z"/>
      <path d="M20 60 q14 6 30 4 M60 64 q14 0 26 -6" fill="none" stroke="#b79653" stroke-width="2" stroke-linecap="round" opacity=".6"/>
      ${last ? chest : palm}
      <circle class="badge" cx="${last ? 34 : 38}" cy="48" r="14"/>
      <text class="num" x="${last ? 34 : 38}" y="55" text-anchor="middle">${n}</text>
      <g class="tick"><circle cx="90" cy="28" r="12" fill="#2e7d32" stroke="#fff" stroke-width="2.5"/><path d="M83 28 l5 5 l9 -10" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></g>
    </svg>`;
  };

  TV.compass = function () {
    return `<svg class="compass" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="46" fill="#f3e5bf" stroke="#79532F" stroke-width="6"/>
      <circle cx="50" cy="50" r="37" fill="none" stroke="#79532F" stroke-width="1.5" stroke-dasharray="2 3"/>
      <path d="M50 10 L58 50 L50 90 L42 50Z" fill="#9a6a3a" stroke="#392718" stroke-width="1.5"/>
      <path d="M10 50 L50 42 L90 50 L50 58Z" fill="#c9a06a" stroke="#392718" stroke-width="1.5"/>
      <path d="M50 10 L55 34 L50 50 L45 34Z" fill="#b5382a"/>
      <circle cx="50" cy="50" r="5" fill="#EBC34F" stroke="#392718" stroke-width="2"/></svg>`;
  };

  TV.trophy = function () {
    return `<svg viewBox="0 0 100 110" aria-hidden="true">
      <path d="M26 12 H74 V44 Q74 66 50 70 Q26 66 26 44Z" fill="#f0c443" stroke="#392718" stroke-width="4" stroke-linejoin="round"/>
      <path d="M26 20 H12 Q10 44 30 50 M74 20 H88 Q90 44 70 50" fill="none" stroke="#392718" stroke-width="4" stroke-linecap="round"/>
      <path d="M26 20 H12 Q10 44 30 50 M74 20 H88 Q90 44 70 50" fill="none" stroke="#f0c443" stroke-width="1.8" stroke-linecap="round"/>
      <rect x="44" y="68" width="12" height="16" fill="#e0a800" stroke="#392718" stroke-width="3"/>
      <path d="M28 98 Q28 84 50 84 Q72 84 72 98Z" fill="#79532F" stroke="#392718" stroke-width="4" stroke-linejoin="round"/>
      <path d="M36 20 V44" stroke="#fff6bf" stroke-width="5" stroke-linecap="round" opacity=".7"/>
      <path d="M50 24 l4 9 10 1 -8 6 3 10 -9 -6 -9 6 3 -10 -8 -6 10 -1Z" fill="#fff6bf" stroke="#b88416" stroke-width="1.5"/></svg>`;
  };

  // ------------------------------------------------------------ sound (synthesised – no audio files needed)
  TV.Sound = (function () {
    let ctx = null, master = null, wavesSrc = null, wavesGain = null;
    let on = TV.ls.get('tv_sound') !== '0';
    function ensure() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { ctx = new AC(); } catch (e) { return null; }
        master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }
    function tone(f, d, type, v, t0, slide) {
      if (!on) return; const c = ensure(); if (!c) return;
      const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + (t0 || 0);
      o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v || 0.2, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + d + 0.05);
    }
    function noiseBuf(c, secs) {
      const b = c.createBuffer(1, c.sampleRate * secs, c.sampleRate), d = b.getChannelData(0);
      let last = 0; for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
      return b;
    }
    const api = {
      get on() { return on; },
      unlock() { if (on) ensure(); },
      toggle() { on = !on; TV.ls.set('tv_sound', on ? '1' : '0'); if (!on) api.stopWaves(); else { ensure(); } return on; },
      bell() { tone(1175, 1.3, 'sine', 0.28); tone(1760, 1.0, 'sine', 0.1); tone(587, 1.4, 'triangle', 0.16); tone(1175, 1.3, 'sine', 0.24, 0.42); tone(1760, 1.0, 'sine', 0.08, 0.42); },
      tick() { tone(660, 0.09, 'triangle', 0.12); },
      coins(n) { for (let i = 0; i < (n || 8); i++) tone(1500 + Math.random() * 900, 0.16, 'square', 0.05, i * 0.065); },
      chest() { tone(110, 0.7, 'sawtooth', 0.09, 0, 60); [880, 1175, 1480, 1760, 2093].forEach((f, i) => tone(f, 0.5, 'sine', 0.12, 0.45 + i * 0.09)); },
      steal() { for (let i = 0; i < 8; i++) tone(2100 - i * 150, 0.14, 'square', 0.05, i * 0.07); tone(400, 0.5, 'sawtooth', 0.05, 0, 120); },
      fanfare() { [[523, 0], [659, 0.18], [784, 0.36], [1046, 0.56]].forEach(([f, t]) => { tone(f, 0.45, 'triangle', 0.22, t); tone(f * 2, 0.4, 'sine', 0.06, t); }); tone(1046, 1.2, 'triangle', 0.22, 0.9); tone(784, 1.2, 'triangle', 0.14, 0.9); tone(659, 1.2, 'triangle', 0.14, 0.9); },
      startWaves() {
        if (!on || wavesSrc) return; const c = ensure(); if (!c) return;
        wavesSrc = c.createBufferSource(); wavesSrc.buffer = noiseBuf(c, 6); wavesSrc.loop = true;
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 650;
        wavesGain = c.createGain(); wavesGain.gain.value = 0.0;
        const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.12; lg.gain.value = 0.05; lfo.connect(lg); lg.connect(wavesGain.gain); lfo.start();
        wavesGain.gain.setValueAtTime(0.06, c.currentTime);
        wavesSrc.connect(lp); lp.connect(wavesGain); wavesGain.connect(master); wavesSrc.start();
      },
      stopWaves() { try { if (wavesSrc) wavesSrc.stop(); } catch (e) { /* ignore */ } wavesSrc = null; }
    };
    document.addEventListener('pointerdown', () => { if (on) ensure(); }, { passive: true });
    return api;
  })();
  TV.soundButton = function (btn, withWaves) {
    const paint = () => { btn.textContent = TV.Sound.on ? '🔊' : '🔇'; btn.setAttribute('aria-label', TV.Sound.on ? 'Sound on' : 'Sound off'); };
    paint();
    btn.onclick = () => { const on = TV.Sound.toggle(); if (withWaves) { on ? TV.Sound.startWaves() : TV.Sound.stopWaves(); } paint(); };
  };

  // ------------------------------------------------------------ effects
  TV.confetti = function (ms) {
    const cv = document.createElement('canvas'); cv.className = 'confetti'; document.body.appendChild(cv);
    const ctx = cv.getContext('2d'); let w, h;
    const fit = () => { w = cv.width = innerWidth; h = cv.height = innerHeight; }; fit();
    const cols = ['#EBC34F', '#c0392b', '#2f6fc0', '#2e8b3d', '#e75fa0', '#17a2a2', '#fff3c4'];
    const ps = Array.from({ length: 150 }, () => ({ x: Math.random() * w, y: -Math.random() * h, r: 5 + Math.random() * 7, vy: 2 + Math.random() * 3.5, vx: -1 + Math.random() * 2, rot: Math.random() * 6, vr: -0.2 + Math.random() * 0.4, c: cols[(Math.random() * cols.length) | 0] }));
    const end = performance.now() + (ms || 5000);
    (function loop(t) {
      ctx.clearRect(0, 0, w, h);
      ps.forEach((p) => { p.x += p.vx; p.y += p.vy; p.rot += p.vr; if (p.y > h + 20 && t < end - 1200) { p.y = -20; p.x = Math.random() * w; }
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 3, p.r, p.r * 0.6); ctx.restore(); });
      if (t < end) requestAnimationFrame(loop); else cv.remove();
    })(performance.now());
  };
  TV.coinRain = function (container, n) {
    const box = document.createElement('div'); box.className = 'rain';
    for (let i = 0; i < (n || 22); i++) {
      const c = document.createElement('i'); c.className = 'coin';
      c.style.left = Math.random() * 100 + '%'; c.style.animationDuration = 2.4 + Math.random() * 2.4 + 's'; c.style.animationDelay = Math.random() * 1.6 + 's';
      c.style.fontSize = 18 + Math.random() * 18 + 'px'; box.appendChild(c);
    }
    container.prepend(box); setTimeout(() => box.remove(), 7000);
  };
  // coins flying between two elements
  TV.flyCoins = function (fromEl, toEl, n, done) {
    if (!fromEl || !toEl) { done && done(); return; }
    const a = fromEl.getBoundingClientRect(), b = toEl.getBoundingClientRect(); n = n || 9;
    let finished = 0;
    for (let i = 0; i < n; i++) {
      const c = document.createElement('i'); c.className = 'coin flycoin'; document.body.appendChild(c);
      const sx = a.left + a.width / 2, sy = a.top + a.height / 2, ex = b.left + b.width / 2, ey = b.top + b.height / 2;
      const mx = (sx + ex) / 2 + (Math.random() * 80 - 40), my = Math.min(sy, ey) - 50 - Math.random() * 60;
      const an = c.animate([
        { transform: `translate(${sx}px,${sy}px) scale(.6)`, opacity: 0 },
        { transform: `translate(${mx}px,${my}px) scale(1.2)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${ex}px,${ey}px) scale(.7)`, opacity: 0.9 }
      ], { duration: 1100 + Math.random() * 500, delay: i * 90, easing: 'ease-in-out', fill: 'both' });
      an.onfinish = () => { c.remove(); if (++finished === n) done && done(); };
    }
  };

  // ------------------------------------------------------------ Firebase
  TV.fatal = function (err) {
    const code = (err && (err.code || err.message)) || String(err);
    let msg = 'Something went wrong while connecting. Please check your internet and reload.';
    if (code === 'NOT_CONFIGURED') msg = 'Firebase is not set up yet. Open firebase-config.js, paste your project keys, and publish again (see README).';
    else if (code === 'SDK_BLOCKED') msg = 'Could not load the Firebase library. Check the internet connection and reload.';
    else if (/operation-not-allowed|admin-restricted/.test(code)) msg = 'Anonymous sign-in is turned off. In Firebase → Authentication → Sign-in method, enable “Anonymous”.';
    else if (/network/.test(code)) msg = 'No internet connection. Please reconnect and reload.';
    const app = document.getElementById('app') || document.body;
    app.innerHTML = `<div class="wrap narrow" style="padding-top:40px"><div class="card pad center"><h2 class="head">Anchor’s stuck!</h2>
      <p style="font-weight:800;font-size:19px">${TV.esc(msg)}</p><p class="muted" style="font-size:13px">${TV.esc(code)}</p>
      <div class="row-btns"><button class="btn btn-gold" onclick="location.reload()">Try again</button><a class="btn btn-ghost" href="index.html">Home</a></div></div></div>`;
  };
  TV.init = async function () {
    const cfg = window.FIREBASE_CONFIG;
    if (!cfg || /PASTE_/.test(String(cfg.apiKey) + String(cfg.databaseURL))) throw { code: 'NOT_CONFIGURED' };
    if (!window.firebase) throw { code: 'SDK_BLOCKED' };
    firebase.initializeApp(cfg);
    const auth = firebase.auth();
    const user = await new Promise((resolve, reject) => {
      let asked = false;
      const un = auth.onAuthStateChanged((u) => {
        if (u) { un(); resolve(u); } else if (!asked) { asked = true; auth.signInAnonymously().catch(reject); }
      }, reject);
    });
    TV.uid = user.uid;
    TV.db = firebase.database();
    TV.TS = firebase.database.ServerValue.TIMESTAMP;
    TV.db.ref('.info/serverTimeOffset').on('value', (s) => { TV.offset = s.val() || 0; });
    TV.db.ref('.info/connected').on('value', (s) => { TV.connected = !!s.val(); TV.onConn && TV.onConn(TV.connected); });
  };
  TV.banner = function (text, cls) {
    let b = document.getElementById('tv-banner');
    if (!text) { b && b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = 'tv-banner'; document.body.appendChild(b); }
    b.className = 'banner ' + (cls || ''); b.textContent = text;
  };

  // ------------------------------------------------------------ scoring maths
  // per-team stats from the host-written results (Average Response Time = average of CORRECT answers)
  TV.stats = function (teams, results) {
    const out = {};
    TV.byOrder(teams).forEach((tid) => { out[tid] = { gold: teams[tid].gold || 0, correct: 0, wrong: 0, unanswered: 0, sum: 0, avg: null }; });
    Object.keys(results || {}).forEach((ik) => {
      const en = (results[ik] && results[ik].entries) || {};
      Object.keys(out).forEach((tid) => {
        const e = en[tid];
        if (!e) out[tid].unanswered++;
        else if (e.ok) { out[tid].correct++; out[tid].sum += e.ms || 0; } else out[tid].wrong++;
      });
    });
    Object.keys(out).forEach((tid) => { if (out[tid].correct) out[tid].avg = out[tid].sum / out[tid].correct; });
    return out;
  };
  // gold ↓, correct answers ↓, average correct time ↑ ; equal on all three = shared rank
  TV.rank = function (teams, results) {
    const st = TV.stats(teams, results);
    const cmp = (a, b) => (b.gold - a.gold) || (b.correct - a.correct) || ((a.avg == null ? 1e12 : a.avg) - (b.avg == null ? 1e12 : b.avg));
    const list = TV.byOrder(teams).map((tid) => ({ tid, team: teams[tid], st: st[tid] }));
    list.sort((a, b) => cmp(a.st, b.st) || (a.team.order - b.team.order));
    list.forEach((x, i) => { x.rank = i && cmp(list[i - 1].st, x.st) === 0 ? list[i - 1].rank : i + 1; });
    return list;
  };

  // ------------------------------------------------------------ final screen (host + players)
  TV.finalHTML = function (teams, results, opts) {
    opts = opts || {};
    const r = TV.rank(teams, results), champs = r.filter((x) => x.rank === 1);
    const names = champs.map((x) => TV.esc(x.team.name)).join(' &amp; ');
    const lead = champs[0];
    const rows = r.map((x) => `<tr><td><span style="display:inline-block;width:34px;vertical-align:middle">${TV.ship(x.team.color)}</span> ${TV.esc(x.team.name)}</td>
      <td>${x.st.gold}</td><td class="ok">${x.st.correct}</td><td class="no">${x.st.wrong}</td><td>${x.st.unanswered}</td><td>${x.st.avg == null ? '—' : TV.sec(x.st.avg)}</td><td>#${x.rank}</td></tr>`).join('');
    const ik = Object.keys(results || {}).sort((a, b) => +a.slice(1) - +b.slice(1));
    const det = ik.map((k) => `<tr><td>Island ${k.slice(1)}</td>${r.map((x) => { const e = ((results[k] || {}).entries || {})[x.tid]; return e ? `<td class="${e.ok ? 'ok' : 'no'}">${e.ok ? '✓' : '✗'} ${e.choice} · ${TV.sec(e.ms)}</td>` : '<td>—</td>'; }).join('')}</tr>`).join('');
    return `<div class="final card pad">
      <div class="champ">🏆 THE TREASURE CHAMPIONS!</div>
      <div class="trophy-row"><div style="width:clamp(70px,18vw,130px)">${TV.chest(true)}</div><div class="winship bob">${TV.ship(lead.team.color)}</div><div>${TV.trophy()}</div></div>
      <div class="champname">${names}</div>
      <div class="champgold"><i class="coin"></i> ${lead.st.gold} gold${champs.length > 1 ? ' each' : ''}</div>
      <h2 class="head" style="margin-top:14px">Final Ranking</h2>
      <div class="fleet-list">${r.map((x) => `<div class="fleet-card ${x.rank === 1 ? 'lead' : ''}${opts.mine === x.tid ? ' lead' : ''}" style="grid-template-columns:34px 64px minmax(0,1fr) auto">
        <div class="rk">${x.rank === 1 ? '👑' : x.rank}</div>${TV.shipBox(x.team.color)}<div class="tn"><b>${TV.esc(x.team.name)}${opts.mine === x.tid ? ' (you)' : ''}</b></div>
        <div class="gold"><i class="coin"></i><b>${x.st.gold}</b></div></div>`).join('')}</div>
      <h2 class="head" style="margin-top:16px">Team Summary</h2>
      <div class="table-wrap"><table class="res"><thead><tr><th>Team</th><th>Total Gold</th><th>Correct Answers</th><th>Incorrect Answers</th><th>Unanswered Questions</th><th>Average Response Time</th><th>Final Rank</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div id="detail" class="table-wrap hidden"><table class="res"><thead><tr><th>Island</th>${r.map((x) => `<th>${TV.esc(x.team.name)}</th>`).join('')}</tr></thead><tbody>${det}</tbody></table></div>
      <div class="row-btns">${opts.again ? '<button class="btn btn-gold" id="again">Play Again</button>' : '<div class="waitline center" style="flex:1 1 100%;color:var(--wood)">Waiting for the captain to play again…</div>'}
        <button class="btn btn-wood" id="viewres">View Results</button><button class="btn btn-ghost" id="home">Back to Home</button></div>
    </div>`;
  };
  TV.bindFinal = function (root, handlers) {
    const q = (s) => root.querySelector(s);
    q('#viewres').onclick = () => { const d = q('#detail'); d.classList.toggle('hidden'); if (!d.classList.contains('hidden')) d.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    q('#home').onclick = handlers.home;
    if (q('#again')) q('#again').onclick = handlers.again;
  };
})();
