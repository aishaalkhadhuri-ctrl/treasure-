/*
 * THE TREASURE VOYAGE — Host Dashboard (teacher)
 * The teacher's device is the referee: it owns the question bank, closes rounds,
 * works out the fastest correct team from SERVER timestamps, and writes the scores.
 * Students can only write their own answer (with a server timestamp) and, if they won, one reward choice.
 */
(function () {
  'use strict';
  const { esc, ship, shipBox } = TV;
  const app = document.getElementById('app');
  const $ = (id) => document.getElementById(id);
  const LETTERS = ['A', 'B', 'C', 'D'];

  let code = null, ref = null, setup = null, screen = null, timerHandle = null;
  let S = blank();
  let sigs = {}, seen = {}, applying = {}, finishing = false, forceEnd = false, lastDigit = null, prevGold = null, prevDone = null, wideMode = null;

  function blank() { return { meta: {}, teams: {}, claims: {}, presence: {}, state: {}, results: {}, answers: {}, rewardChoice: {} }; }

  boot();
  async function boot() {
    try { await TV.init(); } catch (e) { return TV.fatal(e); }
    TV.onConn = updateTop;
    window.addEventListener('resize', () => { if (screen === 'game' && (innerWidth >= 720) !== wideMode) updateGame(); });
    const saved = TV.ls.get('tv_host');
    if (saved) {
      try {
        const m = await TV.db.ref('rooms/' + saved + '/meta').once('value');
        if (m.exists() && m.val().hostUid === TV.uid) return attach(saved);
      } catch (e) { /* fall through to setup */ }
      TV.ls.del('tv_host');
    }
    initSetup(); renderSetup();
  }

  // =================================================================== SETUP
  function initSetup() { setup = { timer: 30, teams: [0, 1].map((i) => ({ name: TV.PALETTE[i].name, ci: i })) }; }
  function freeColor() { const used = new Set(setup.teams.map((t) => t.ci)); for (let i = 0; i < TV.PALETTE.length; i++) if (!used.has(i)) return i; return 0; }

  function renderSetup(error) {
    screen = 'setup';
    const n = setup.teams.length;
    app.innerHTML = `<div class="wrap narrow">
      <header class="topbar"><div class="brand">${TV.compass()}<h1 class="head">The Treasure Voyage</h1></div></header>
      <section class="card pad">
        <h2 class="head">Prepare Your Fleet</h2>
        <div class="center" style="font-weight:900;font-size:20px">Number of Teams</div>
        <div class="stepper"><button class="btn btn-wood sq" id="minus" aria-label="Fewer teams" ${n <= 2 ? 'disabled' : ''}>−</button><div class="num" id="count">${n}</div><button class="btn btn-wood sq" id="plus" aria-label="More teams" ${n >= 10 ? 'disabled' : ''}>+</button></div>
        <div class="team-grid">${setup.teams.map((t, i) => `<div class="team-card">${shipBox(TV.PALETTE[t.ci].hex)}
          <input data-i="${i}" value="${esc(t.name)}" maxlength="24" aria-label="Team ${i + 1} name" placeholder="Team name">
          <button class="del" data-del="${i}" aria-label="Remove team" ${n <= 2 ? 'disabled' : ''}>✕</button></div>`).join('')}</div>
        <div class="opt-row"><span>⏱ Question timer</span><span class="stepper small" style="margin:0;gap:10px"><button class="btn btn-wood xs" id="tm">−</button><span class="num" id="tv">${setup.timer}s</span><button class="btn btn-wood xs" id="tp">+</button></span></div>
        ${error ? `<div class="err">${esc(error)}</div>` : ''}
        <button class="btn btn-gold wide" id="create">Create Game Room</button>
      </section></div>`;
    $('minus').onclick = () => { setup.teams.pop(); renderSetup(); };
    $('plus').onclick = () => { setup.teams.push({ name: TV.PALETTE[freeColor()].name, ci: freeColor() }); renderSetup(); };
    app.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => { setup.teams.splice(+b.dataset.del, 1); renderSetup(); }));
    app.querySelectorAll('input[data-i]').forEach((inp) => (inp.oninput = () => { setup.teams[+inp.dataset.i].name = inp.value; }));
    $('tm').onclick = () => { setup.timer = Math.max(10, setup.timer - 5); $('tv').textContent = setup.timer + 's'; };
    $('tp').onclick = () => { setup.timer = Math.min(120, setup.timer + 5); $('tv').textContent = setup.timer + 's'; };
    $('create').onclick = createRoom;
  }

  function genCode() { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = ''; for (let i = 0; i < 6; i++) c += a[(Math.random() * a.length) | 0]; return c; }

  async function createRoom() {
    const btn = $('create'); btn.disabled = true; btn.textContent = 'Building the room…';
    try {
      let c = null;
      for (let k = 0; k < 6 && !c; k++) { const t = genCode(); const m = await TV.db.ref('rooms/' + t + '/meta').once('value'); if (!m.exists()) c = t; }
      if (!c) throw new Error('No free game code found, try again.');
      const teams = {};
      setup.teams.forEach((t, i) => { teams['t' + (i + 1)] = { name: (t.name || '').trim() || TV.PALETTE[t.ci].name, color: TV.PALETTE[t.ci].hex, gold: 0, order: i + 1 }; });
      await TV.db.ref('rooms/' + c).set({
        meta: { hostUid: TV.uid, createdAt: TV.TS, timer: setup.timer, total: TV.TOTAL },
        teams, state: { phase: 'lobby', paused: false, pausedTotal: 0 }, hostOnline: { online: true, ts: TV.TS }
      });
      attach(c);
    } catch (e) {
      renderSetup('Could not create the room (' + (e.code || e.message) + '). Check that the database rules are published and Anonymous sign-in is enabled — see the README.');
    }
  }

  // =================================================================== ROOM CONNECTION
  function attach(c) {
    code = c; ref = TV.db.ref('rooms/' + c); TV.ls.set('tv_host', c);
    TV.db.ref('.info/connected').on('value', (s) => {
      if (!s.val() || !ref) return;
      const h = ref.child('hostOnline');
      h.onDisconnect().set({ online: false, ts: TV.TS });
      h.set({ online: true, ts: TV.TS });
    });
    ref.on('value', (snap) => onData(snap.val()), (err) => TV.banner('Cannot read the room: ' + err.message));
    clearInterval(timerHandle); timerHandle = setInterval(tick, 250);
  }

  function onData(v) {
    if (!v) {
      TV.ls.del('tv_host'); ref && ref.off(); clearInterval(timerHandle); ref = null; screen = null; sigs = {};
      initSetup(); renderSetup('That voyage no longer exists. Create a new one.'); return;
    }
    S = { meta: v.meta || {}, teams: v.teams || {}, claims: v.claims || {}, presence: v.presence || {}, state: v.state || {}, results: v.results || {}, answers: v.answers || {}, rewardChoice: v.rewardChoice || {} };
    render(); maybeApplyReward(); maybeFinish();
  }

  const claimedCount = () => Object.keys(S.claims).filter((t) => S.teams[t]).length;
  const isOnline = (t) => !!S.claims[t] && !!S.presence[t] && S.presence[t].online === true;
  const phase = () => S.state.phase || 'lobby';

  // =================================================================== RENDER ROUTER
  function render() {
    const ph = phase();
    if (ph === 'final') return renderFinalScreen();
    if (ph === 'lobby') { if (screen !== 'lobby') buildLobby(); updateLobby(); }
    else { if (screen !== 'game') buildGame(); updateGame(); }
    updateTop(); renderOverlay();
  }

  function shell(inner) {
    return `<div class="wrap">
      <header class="topbar"><div class="brand">${TV.compass()}<h1 class="head">The Treasure Voyage</h1></div>
        <div class="toprow"><span class="pill code" id="tCode" title="Game code">${esc(code)}</span><span class="pill live" id="tLive">● Live</span>
          <span class="explored" id="tExp"></span><span class="grow"></span>
          <button class="icon-btn" id="bSound"></button><button class="icon-btn" id="bPause" aria-label="Pause or resume">⏸</button><button class="icon-btn" id="bSet" aria-label="Settings">⚙</button></div></header>
      ${inner}</div><div id="ovl"></div>`;
  }
  function bindTop() {
    TV.soundButton($('bSound'), true);
    $('bPause').onclick = togglePause;
    $('bSet').onclick = openSettings;
  }
  function updateTop() {
    const live = $('tLive'); if (!live) return;
    const st = S.state;
    live.className = 'pill live' + (!TV.connected ? ' off' : st.paused ? ' paused' : '');
    live.textContent = !TV.connected ? '● Reconnecting…' : st.paused ? '⏸ Paused' : '● Live';
    $('tExp').textContent = Object.keys(S.results).length + ' / ' + TV.TOTAL + ' Islands Explored';
    $('bPause').textContent = st.paused ? '▶' : '⏸';
    $('bPause').title = st.paused ? 'Resume' : 'Pause';
    TV.banner(!TV.connected ? 'Connection lost — reconnecting… Scores are safe in the cloud.' : st.paused ? 'Voyage paused — all student screens are frozen.' : '', !TV.connected ? '' : 'info');
  }

  // =================================================================== LOBBY
  function joinUrl() { const u = new URL('play.html', location.href); u.search = ''; u.hash = ''; u.searchParams.set('code', code); return u.toString(); }

  function buildLobby() {
    screen = 'lobby'; sigs = {};
    const url = joinUrl();
    app.innerHTML = shell(`<div class="lobby">
      <section class="card pad qrbox"><h2 class="head">Join the Voyage</h2>
        <div class="qr" id="qr"></div>
        <div class="bigcode">${esc(code)}</div>
        <div class="how">Scan the QR code to join the adventure!<br>Enter your team name and get ready to sail!</div>
        <div class="linkrow"><input id="lnk" readonly value="${esc(url)}" aria-label="Join link"><button class="btn btn-wood sm" id="copy">Copy Link</button></div>
      </section>
      <section class="card pad"><h2 class="head">Crew on Deck <span id="cnt" style="font-family:var(--body);font-weight:900"></span></h2>
        <div class="crew" id="crew"></div><div class="muted center" id="startNote" style="font-weight:700;margin-bottom:8px"></div>
        <button class="btn btn-gold wide" id="start">Start the Voyage</button></section></div>`);
    bindTop();
    try { $('qr').innerHTML = TVQR.svg(url, 240); }
    catch (e) { $('qr').innerHTML = '<div style="padding:30px;line-height:1.3;color:#6b2412;font-weight:800">QR code could not be drawn.<br>Use the code or link instead.</div>'; }
    $('copy').onclick = async () => {
      try { await navigator.clipboard.writeText(url); } catch (e) { $('lnk').select(); document.execCommand && document.execCommand('copy'); }
      TV.toast('Link copied!');
    };
    $('start').onclick = () => { TV.Sound.startWaves(); TV.Sound.bell(); ref.child('state').update({ phase: 'map' }); };
    $('crew').onclick = (e) => {
      const b = e.target.closest('[data-rel]'); if (!b) return;
      ref.child('claims/' + b.dataset.rel).remove(); ref.child('presence/' + b.dataset.rel).remove();
    };
  }
  function updateLobby() {
    const ids = TV.byOrder(S.teams), on = ids.filter(isOnline).length;
    $('cnt').textContent = `· ${on} / ${ids.length} connected`;
    $('crew').innerHTML = ids.map((t) => {
      const tm = S.teams[t], online = isOnline(t);
      return `<div class="crew-row">${shipBox(tm.color)}<div class="nm">${esc(tm.name)}<small>${S.claims[t] ? 'Captain on board' : 'Waiting for a captain'}</small></div>
        <span class="st">${online ? '🟢 Connected' : '🔴 Offline'}</span>
        ${S.claims[t] ? `<button class="btn xs btn-ghost" data-rel="${t}" title="Free this ship so another device can join" aria-label="Free this ship">↺</button>` : ''}</div>`;
    }).join('');
    $('start').disabled = on < 1;
    $('startNote').textContent = on < 1 ? 'Waiting for at least one team to connect…' : on < ids.length ? 'You can start now or wait for the other ships.' : 'All ships are ready!';
  }

  // =================================================================== MAP + FLEET
  function layout(wide) {
    const pos = [];
    if (wide) {
      const xs = [12, 31, 50, 69, 88];
      for (let i = 0; i < 10; i++) { const row = i < 5 ? 0 : 1; let col = i % 5; if (row) col = 4 - col; pos.push({ x: xs[col], y: (row ? 33 : 13) + (col % 2 ? 3 : -2) }); }
      return { H: 46, w: 15, pos, shipDy: 8 };
    }
    const xs = [20, 50, 80];
    for (let i = 0; i < 10; i++) { const row = Math.floor(i / 3); let col = i % 3; if (row % 2) col = 2 - col; pos.push({ x: xs[col], y: 14 + row * 28 + (col % 2 ? 4 : -2) }); }
    return { H: 112, w: 26, pos, shipDy: 14 };
  }

  function buildGame() {
    screen = 'game'; sigs = {}; prevDone = null; wideMode = null;
    app.innerHTML = shell(`<div class="game">
      <section class="card map-card"><div class="map-head"><div class="hint" id="hint"></div>${TV.compass()}</div><div class="map" id="map"></div></section>
      <section class="card fleet"><h2 class="head">The Fleet</h2><div class="fleet-list" id="fleet"></div></section></div>`);
    bindTop();
    $('fleet').onclick = (e) => {
      const b = e.target.closest('[data-adj]'); if (!b) return;
      const tid = b.closest('[data-tid]').dataset.tid;
      ref.child('teams/' + tid + '/gold').transaction((v) => Math.max(0, (v || 0) + (+b.dataset.adj)));
    };
  }

  function buildMap() {
    wideMode = innerWidth >= 720;
    const L = layout(wideMode), map = $('map');
    map.style.aspectRatio = '100 / ' + L.H;
    let d = '';
    L.pos.forEach((p, i) => { d += (i ? ' L ' : 'M ') + p.x + ' ' + p.y; });
    map.innerHTML = `<svg class="paths" viewBox="0 0 100 ${L.H}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>` +
      L.pos.map((p, i) => { const last = i === 9, w = L.w * (last ? 1.18 : 1);
        return `<button class="island" data-n="${i + 1}" style="left:${p.x}%;top:${(p.y / L.H) * 100}%;width:${w}%" aria-label="Island ${i + 1}">${TV.island(i + 1, last)}</button>`; }).join('') +
      `<div class="mapship" id="mapship" style="width:${L.w * 0.75}%"></div>`;
    map.onclick = (e) => { const b = e.target.closest('.island'); if (b && !b.disabled) startRound(+b.dataset.n); };
    map._L = L; prevDone = null;
  }

  function updateGame() {
    if (wideMode !== (innerWidth >= 720)) buildMap();
    const map = $('map'), L = map._L, ph = phase(), st = S.state;
    const done = new Set(Object.keys(S.results));
    map.querySelectorAll('.island').forEach((b) => {
      const n = +b.dataset.n, ik = 'i' + n, isDone = done.has(ik), active = ph === 'round' && st.islandKey === ik;
      b.classList.toggle('done', isDone && !active); b.classList.toggle('active', active);
      b.disabled = !(ph === 'map' && !isDone && !st.paused);
      if (prevDone && isDone && !prevDone.has(ik) && ph === 'map') { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
    });
    prevDone = done;
    $('hint').innerHTML = ph === 'map' ? (done.size ? '<b>Captain,</b> choose the next island!' : '<b>Captain,</b> tap an island to reveal its question!') : 'Voyage in progress…';
    // leader's ship sails to the newest island
    const ranked = TV.rank(S.teams, S.results), lead = ranked[0];
    const cur = ph === 'map' || !st.island ? Math.max(0, ...[...done].map((k) => +k.slice(1))) : st.island;
    const idx = Math.min(9, Math.max(0, cur ? cur - 1 : 0)), p = L.pos[idx], ms = $('mapship');
    if (lead) { ms.innerHTML = ship(lead.team.color); ms.style.left = p.x + (wideMode ? -1 : -9) + '%'; ms.style.top = ((p.y + L.shipDy) / L.H) * 100 + '%'; }
    updateFleet();
  }

  function updateFleet() {
    const r = TV.rank(S.teams, S.results), cur = {};
    $('fleet').innerHTML = r.map((x) => {
      cur[x.tid] = x.st.gold;
      const crown = x.rank === 1 && x.st.gold > 0, on = isOnline(x.tid);
      return `<div class="fleet-card${crown ? ' lead' : ''}${prevGold && prevGold[x.tid] !== x.st.gold ? ' bump' : ''}" data-tid="${x.tid}">
        <div class="rk">${x.rank}</div>${shipBox(x.team.color)}
        <div class="tn"><b>${crown ? '👑 ' : ''}${esc(x.team.name)}</b><span class="st">${on ? '🟢 Connected' : '🔴 Offline'}</span></div>
        <div class="gold"><i class="coin"></i><b>${x.st.gold}</b></div>
        <div class="adj"><button class="btn xs btn-ghost" data-adj="-10" aria-label="Remove 10 gold">−</button><button class="btn xs btn-ghost" data-adj="10" aria-label="Add 10 gold">+</button></div></div>`;
    }).join('');
    prevGold = cur;
  }

  // =================================================================== ROUNDS
  function startRound(n) {
    const ik = 'i' + n;
    if (phase() !== 'map' || S.results[ik] || S.state.paused) return;
    const q = TV.QUESTIONS[n - 1]; if (!q) return;
    const dur = +S.meta.timer || 30, startAt = TV.now() + 3400;
    forceEnd = false; lastDigit = null;
    ref.child('state').set({
      phase: 'round', paused: false, pausedTotal: 0, islandKey: ik, island: n, startAt, duration: dur,
      endsAt: startAt + dur * 1000 + 1500, question: { text: q.text, options: q.options }
    });
  }

  function maybeFinish() {
    const st = S.state; if (st.phase !== 'round' || finishing || st.paused) return;
    const now = TV.now(); if (now < st.startAt) return;
    const answered = Object.keys(S.answers[st.islandKey] || {}).length, claimed = claimedCount();
    if (forceEnd || now >= st.endsAt + 400 || (claimed > 0 && answered >= claimed)) finishRound();
  }

  function finishRound() {
    const st = S.state, ik = st.islandKey; if (finishing || st.phase !== 'round' || S.results[ik]) return;
    finishing = true;
    const q = TV.QUESTIONS[st.island - 1], ans = S.answers[ik] || {}, entries = {};
    let winner = null, best = Infinity;
    TV.byOrder(S.teams).forEach((tid) => {
      const a = ans[tid]; if (!a) return;
      const ms = Math.max(0, a.ts - st.startAt - (st.pausedTotal || 0)), ok = a.choice === q.answer;
      entries[tid] = { choice: a.choice, ms, ok };
      if (ok && ms < best) { best = ms; winner = tid; }
    });
    const up = {};
    up['results/' + ik] = { answer: q.answer, explain: q.explain, winner: winner, winnerMs: winner ? best : null, entries };
    up['state/phase'] = 'reveal'; up['state/winner'] = winner; up['state/winnerMs'] = winner ? best : null;
    ref.update(up).catch((e) => TV.toast('Could not close the round: ' + e.message)).then(() => { finishing = false; forceEnd = false; });
  }

  function continueVoyage() {
    const explored = Object.keys(S.results).length;
    ref.child('state').update({ phase: explored >= TV.TOTAL ? 'final' : 'map', islandKey: null, island: null, question: null, winner: null, winnerMs: null, startAt: null, endsAt: null });
  }

  // ---- reward bookkeeping (host is the only one that touches gold)
  function maybeApplyReward() {
    const st = S.state; if (st.phase !== 'reward') return;
    const ik = st.islandKey, res = S.results[ik], ch = S.rewardChoice[ik];
    if (!res || res.reward || !ch || applying[ik] || ch.team !== st.winner || !S.teams[ch.team]) return;
    const W = ch.team, g = (t) => S.teams[t].gold || 0, up = {};
    if (ch.type === 'steal') {
      const v = ch.target;
      if (!S.teams[v] || v === W || g(v) < TV.REWARD) { ref.child('rewardChoice/' + ik).remove(); return; }   // invalid → let the team choose again
      up['teams/' + v + '/gold'] = g(v) - TV.REWARD; up['teams/' + W + '/gold'] = g(W) + TV.REWARD;
      up['results/' + ik + '/reward'] = { type: 'steal', team: W, target: v, amount: TV.REWARD, at: TV.TS };
    } else {
      up['teams/' + W + '/gold'] = g(W) + TV.REWARD;
      up['results/' + ik + '/reward'] = { type: 'earn', team: W, amount: TV.REWARD, at: TV.TS };
    }
    applying[ik] = true;
    ref.update(up).catch((e) => TV.toast('Could not save the reward: ' + e.message)).then(() => { applying[ik] = false; });
  }

  // =================================================================== OVERLAYS (round / reveal / reward)
  function optsHTML(q, answer) {
    return LETTERS.map((L) => `<div class="opt${answer ? (L === answer ? ' right' : ' dim') : ''}"><span class="ltr">${L}</span><span>${esc(q.options[L])}</span></div>`).join('');
  }
  function winLine(name, ms) { return `${esc(name)} ${/s$/i.test(name) ? 'were' : 'was'} fastest! (${TV.sec(ms)})`; }

  function renderOverlay() {
    const el = $('ovl'), st = S.state, ph = phase();
    if (!el) return;
    if (!['round', 'reveal', 'reward'].includes(ph)) { el.innerHTML = ''; sigs.ovl = ''; return; }
    const ik = st.islandKey, res = S.results[ik] || {}, ch = S.rewardChoice[ik] || {};
    const sig = [ph, ik, res.winner, !!res.reward, ch.type, ch.target].join('|');
    if (sig === sigs.ovl) return;
    sigs.ovl = sig;
    if (ph === 'round') { el.innerHTML = roundHTML(); $('endNow').onclick = () => { forceEnd = true; maybeFinish(); }; $('pauseIn').onclick = togglePause; lastDigit = null; tick(); }
    else if (ph === 'reveal') { el.innerHTML = revealHTML(); $('next').onclick = () => (res.winner ? ref.child('state/phase').set('reward') : continueVoyage()); }
    else rewardOverlay(el, ik, res, ch);
  }

  function roundHTML() {
    const st = S.state, q = st.question || {}, n = st.island;
    return `<div class="overlay"><div class="panel">
      <div id="cd" class="cd"><div><small>Island ${n}</small><span id="cdb"><b>3</b></span><small>Get ready, sailors!</small></div></div>
      <div id="qbox" class="card pad hidden">
        <div class="q-island">Island ${n}</div><div class="q-text">${esc(q.text)}</div>
        <div class="opts">${optsHTML(q.options ? q : { options: {} })}</div>
        <div class="timer" id="tbar"><i></i></div>
        <div class="t-row"><span id="tsec" style="font-size:24px">⏱ ${st.duration}s</span><span id="ansCount"></span></div>
        <div class="row-btns"><button class="btn btn-ghost sm" id="pauseIn" style="flex:0 1 auto">⏸ Pause</button><button class="btn btn-ghost sm" id="endNow" style="flex:0 1 auto">End round now</button></div>
      </div></div></div>`;
  }

  function tick() {
    const st = S.state; if (!st || st.phase !== 'round' || !$('cd')) return;
    const now = TV.now();
    if (now < st.startAt) {
      const d = Math.min(3, Math.max(1, Math.ceil((st.startAt - now) / 1000)));
      if (d !== lastDigit) { lastDigit = d; $('cdb').innerHTML = `<b>${d}</b>`; TV.Sound.tick(); }
    } else {
      if ($('qbox').classList.contains('hidden')) { $('cd').classList.add('hidden'); $('qbox').classList.remove('hidden'); if (!seen['bell' + st.islandKey]) { seen['bell' + st.islandKey] = 1; TV.Sound.bell(); } }
      const ref0 = st.paused ? st.pausedAt || now : now;
      const remain = Math.max(0, st.duration * 1000 - (ref0 - st.startAt - (st.pausedTotal || 0)));
      $('tsec').textContent = (st.paused ? '⏸ ' : '⏱ ') + Math.ceil(remain / 1000) + 's';
      $('pauseIn').textContent = st.paused ? '▶ Resume' : '⏸ Pause';
      $('tbar').firstElementChild.style.width = (remain / (st.duration * 1000)) * 100 + '%';
      $('tbar').classList.toggle('low', remain < 6000);
      $('ansCount').textContent = `Answered: ${Object.keys(S.answers[st.islandKey] || {}).length} / ${claimedCount()}`;
    }
    maybeFinish();
  }

  function revealHTML() {
    const st = S.state, ik = st.islandKey, res = S.results[ik] || {}, q = TV.QUESTIONS[st.island - 1], n = st.island;
    const good = !!Object.values(res.entries || {}).some((e) => e.ok);
    const chips = TV.byOrder(S.teams).map((t) => { const e = (res.entries || {})[t], tm = S.teams[t];
      return `<div class="chip ${e ? (e.ok ? 'ok' : 'no') : 'na'}">${shipBox(tm.color)}<span>${esc(tm.name)} ${e ? (e.ok ? '✓' : '✗') + ' ' + e.choice + ' · ' + TV.sec(e.ms) : '— no answer'}</span></div>`; }).join('');
    return `<div class="overlay"><div class="panel card pad">
      <div class="q-island">Island ${n}</div><div class="q-text" style="font-size:clamp(20px,4.6vw,34px)">${esc(q.text)}</div>
      <div class="opts">${optsHTML(q, q.answer)}</div>
      <div class="feedback ${good ? 'good' : 'soft'}">${good ? '✔ ' + TV.PRAISE[n % TV.PRAISE.length] : TV.SOFT[n % TV.SOFT.length]}${good ? '' : '<small>No correct answers this time.</small>'}</div>
      <div class="explain"><b>Grammar rule:</b> ${esc(q.explain)}</div>
      <div class="chips">${chips}</div>
      <div class="row-btns"><button class="btn btn-gold" id="next">${res.winner ? '🏴‍☠️ Open the Treasure' : 'Continue the Voyage'}</button></div></div></div>`;
  }

  function rewardOverlay(el, ik, res, ch) {
    const st = S.state, W = res.winner, wt = S.teams[W] || { name: '?', color: '#999' };
    const reward = res.reward, vic = reward && reward.type === 'steal' ? S.teams[reward.target] : null;
    const first = !seen['rw' + ik];
    let status;
    if (reward) status = reward.type === 'steal' ? `⚔️ ${esc(wt.name)} stole ${TV.REWARD} gold from ${esc(vic ? vic.name : '?')}!` : `💰 ${esc(wt.name)} earned ${TV.REWARD} gold!`;
    else if (ch.type) status = 'Choice received…';
    else status = `Waiting for ${esc(wt.name)} to choose…`;
    el.innerHTML = `<div class="overlay"><div class="panel treasure">
      <div class="tf">🏴‍☠️ TREASURE FOUND!</div>
      <div class="fastest">${winLine(wt.name, res.winnerMs)}</div>
      <div class="tscene"><div class="slot"><div id="wShip" class="shipbox bob">${ship(wt.color)}</div><small>${esc(wt.name)}</small></div>
        <div class="mid" id="chestMid">${TV.chest(false)}</div>
        <div class="slot">${vic ? `<div id="vShip" class="shipbox bob">${ship(vic.color)}</div><small>${esc(vic.name)}</small>` : ''}</div></div>
      <div class="${reward ? 'tresult' : 'waitline'}">${status}</div>
      ${!reward && !ch.type ? `<div class="row-btns" style="margin-top:2px"><button class="btn btn-ghost sm" id="auto" style="flex:0 1 auto">Teacher: give EARN ${TV.REWARD} for them</button></div>` : ''}
      ${reward ? '<div class="row-btns"><button class="btn btn-gold" id="next">Continue the Voyage</button></div>' : ''}
    </div></div>`;
    if ($('auto')) $('auto').onclick = () => ref.child('rewardChoice/' + ik).set({ team: W, type: 'earn' });
    if ($('next')) $('next').onclick = continueVoyage;
    const chest = el.querySelector('.chest'), ov = el.querySelector('.overlay');
    setTimeout(() => chest && chest.classList.add('open'), first ? 350 : 0);
    if (first) { seen['rw' + ik] = 1; TV.coinRain(ov, 26); TV.Sound.chest(); setTimeout(() => TV.Sound.coins(10), 700); }
    if (reward && !seen['fly' + ik]) {
      seen['fly' + ik] = 1;
      setTimeout(() => { TV.flyCoins($('vShip') || $('chestMid'), $('wShip'), 10); reward.type === 'steal' ? TV.Sound.steal() : TV.Sound.coins(10); }, 500);
    }
  }

  // =================================================================== FINAL
  function renderFinalScreen() {
    const sig = JSON.stringify([S.teams, S.results]);
    if (screen === 'final' && sigs.fin === sig) return;
    const first = screen !== 'final'; screen = 'final'; sigs.fin = sig;
    TV.banner('');
    app.innerHTML = `<div class="wrap narrow">${TV.finalHTML(S.teams, S.results, { again: true })}</div>`;
    TV.bindFinal(app, { again: playAgain, home: goHome });
    if (first) { TV.Sound.stopWaves(); TV.Sound.fanfare(); setTimeout(() => TV.Sound.coins(14), 900); TV.confetti(6000); }
  }
  async function playAgain() {
    if (!confirm('Start a new voyage with the same teams? Scores will reset to 0.')) return;
    const up = { results: null, answers: null, rewardChoice: null, state: { phase: 'map', paused: false, pausedTotal: 0 } };
    Object.keys(S.teams).forEach((t) => { up['teams/' + t + '/gold'] = 0; });
    seen = {}; applying = {}; prevGold = null; sigs = {}; screen = null;
    TV.Sound.startWaves();
    try { await ref.update(up); } catch (e) { TV.toast('Could not restart: ' + e.message); }
  }
  async function goHome() {
    if (!confirm('Leave and close this game room for everyone?')) return;
    try { ref.child('hostOnline').onDisconnect().cancel(); ref.off(); await ref.remove(); } catch (e) { /* ignore */ }
    TV.ls.del('tv_host'); TV.banner(''); location.href = 'index.html';
  }

  // =================================================================== PAUSE + SETTINGS
  function togglePause() {
    const st = S.state, now = TV.now();
    if (st.paused) {
      const up = { 'state/paused': false, 'state/pausedAt': null };
      if (st.phase === 'round') { const d = Math.max(0, now - (st.pausedAt || now)); up['state/pausedTotal'] = (st.pausedTotal || 0) + d; up['state/endsAt'] = st.endsAt + d; }
      ref.update(up);
    } else {
      if (st.phase === 'round' && now < st.startAt) return TV.toast('Wait for the question to appear first.');
      ref.update({ 'state/paused': true, 'state/pausedAt': TV.TS });
    }
  }
  function openSettings() {
    const m = document.createElement('div'); m.className = 'modal';
    let t = +S.meta.timer || 30;
    m.innerHTML = `<div class="card pad"><h2 class="head">Settings</h2>
      <div class="opt-row"><span>⏱ Question timer</span><span class="stepper small" style="margin:0;gap:10px"><button class="btn btn-wood xs" id="sm">−</button><span class="num" id="sv">${t}s</span><button class="btn btn-wood xs" id="sp">+</button></span></div>
      <div class="muted center" style="font-weight:700;margin:-6px 0 12px">Applies from the next island.</div>
      <div class="row-btns"><button class="btn btn-gold" id="sx">Done</button><button class="btn btn-ghost" id="sh">End game &amp; go home</button></div></div>`;
    document.body.appendChild(m);
    const set = (v) => { t = Math.min(120, Math.max(10, v)); m.querySelector('#sv').textContent = t + 's'; ref.child('meta/timer').set(t); };
    m.querySelector('#sm').onclick = () => set(t - 5); m.querySelector('#sp').onclick = () => set(t + 5);
    m.querySelector('#sx').onclick = () => m.remove();
    m.querySelector('#sh').onclick = () => { m.remove(); goHome(); };
    m.onclick = (e) => { if (e.target === m) m.remove(); };
  }
})();
