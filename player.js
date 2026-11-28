/*
 * THE TREASURE VOYAGE — Player Interface (one device per team)
 * Students never load the question bank. They only see the current question,
 * can write ONE answer for their own team (stamped by the server), and — if they won the round — one reward choice.
 */
(function () {
  'use strict';
  const { esc, ship, shipBox } = TV;
  const app = document.getElementById('app');
  const $ = (id) => document.getElementById(id);
  const LETTERS = ['A', 'B', 'C', 'D'];
  const KEYS = ['meta', 'teams', 'claims', 'presence', 'state', 'results', 'rewardChoice', 'hostOnline'];

  let code = null, tid = null, ref = null;
  let S = {}, loaded = {}, bodySig = '', raf = 0;
  let locked = {}, late = {}, myAns = {}, ansListening = {}, seen = {}, prevGold = null, lastDigit = null, rewardView = 'choose', choosing = false;

  boot();
  async function boot() {
    try { await TV.init(); } catch (e) { return TV.fatal(e); }
    TV.onConn = (on) => { updateBanner(); if (on) markOnline(); };
    const urlCode = (new URLSearchParams(location.search).get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    let saved = null; try { saved = JSON.parse(TV.ls.get('tv_player') || 'null'); } catch (e) { /* ignore */ }
    if (saved && saved.code && saved.tid && (!urlCode || urlCode === saved.code)) {
      try {
        const c = await TV.db.ref('rooms/' + saved.code + '/claims/' + saved.tid).once('value');
        if (c.val() === TV.uid) return enter(saved.code, saved.tid);
      } catch (e) { /* ignore */ }
      TV.ls.del('tv_player');
    }
    renderJoin(urlCode);
  }

  // =================================================================== JOIN
  function renderJoin(prefill, msg) {
    document.getElementById('tv-banner') && TV.banner('');
    app.innerHTML = `<div class="wrap narrow">
      <header class="topbar"><div class="brand">${TV.compass()}<h1 class="head">The Treasure Voyage</h1></div></header>
      <section class="card pad"><h2 class="head">Join the Voyage</h2>
        <div class="field"><label for="gc">Game Code</label><input id="gc" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="text" value="${esc(prefill || '')}" placeholder="ABC123"></div>
        <div id="jmsg">${msg ? `<div class="err">${esc(msg)}</div>` : ''}</div>
        <div id="teamsBox"></div>
        <button class="btn btn-gold wide" id="joinBtn" disabled>Join the Voyage</button>
        <p class="center muted" style="margin-bottom:0"><a href="index.html" style="color:var(--wood);font-weight:800">← Back to Home</a></p>
      </section></div>`;
    let sel = null, cur = null, off = null;
    const input = $('gc');
    const setMsg = (t) => { $('jmsg').innerHTML = t ? `<div class="err">${esc(t)}</div>` : ''; };
    async function lookup() {
      const c = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); input.value = c;
      sel = null; $('joinBtn').disabled = true; off && off(); off = null; cur = null;
      if (c.length < 6) { $('teamsBox').innerHTML = ''; return; }
      cur = c; setMsg('');
      try {
        const m = await TV.db.ref('rooms/' + c + '/meta').once('value');
        if (cur !== c) return;
        if (!m.exists()) { $('teamsBox').innerHTML = ''; return setMsg('Game code not found. Check the code with your teacher.'); }
        const teams = (await TV.db.ref('rooms/' + c + '/teams').once('value')).val() || {};
        const cr = TV.db.ref('rooms/' + c + '/claims');
        const draw = (claims) => {
          claims = claims || {};
          $('teamsBox').innerHTML = `<div class="field"><label>Select Your Team</label></div><div class="pick">${TV.byOrder(teams).map((t) => {
            const mine = claims[t] === TV.uid, taken = claims[t] && !mine;
            return `<button data-t="${t}" class="${sel === t ? 'sel' : ''}" ${taken ? 'disabled' : ''}>${shipBox(teams[t].color)}<span>${esc(teams[t].name)}<small>${taken ? 'Already has a captain' : mine ? 'Your ship' : 'Free ship'}</small></span></button>`; }).join('')}</div>`;
          $('teamsBox').querySelectorAll('button').forEach((b) => (b.onclick = () => { sel = b.dataset.t; $('joinBtn').disabled = false; draw(claims); }));
        };
        const fn = cr.on('value', (s) => { if (cur === c) draw(s.val()); }, () => { /* ignore */ });
        off = () => cr.off('value', fn);
      } catch (e) { setMsg('Could not look up that code (' + (e.code || e.message) + ').'); }
    }
    input.oninput = lookup;
    $('joinBtn').onclick = async () => {
      if (!sel || !cur) return; $('joinBtn').disabled = true;
      try { await TV.db.ref('rooms/' + cur + '/claims/' + sel).set(TV.uid); off && off(); enter(cur, sel); }
      catch (e) { setMsg('That ship already has a captain, or the room is closed. Please pick another ship.'); $('joinBtn').disabled = false; }
    };
    if (prefill && prefill.length === 6) lookup();
  }

  // =================================================================== SESSION
  function enter(c, t) {
    code = c; tid = t; ref = TV.db.ref('rooms/' + c);
    TV.ls.set('tv_player', JSON.stringify({ code: c, tid: t }));
    S = {}; loaded = {}; bodySig = ''; locked = {}; late = {}; myAns = {}; seen = {}; prevGold = null;
    app.innerHTML = `<div class="wrap narrow pl"><div class="ptop">
        <div class="pbrand"><div style="width:48px;flex:none">${TV.compass()}</div><div class="head">The Treasure Voyage</div></div>
        <button class="icon-btn" id="bSound"></button></div>
      <div class="me" id="me"></div><div id="body"></div></div><div id="pov"></div>`;
    TV.soundButton($('bSound'), false);
    KEYS.forEach((k) => ref.child(k).on('value', (s) => { S[k] = s.val(); loaded[k] = true; schedule(); }, (err) => { TV.banner('Connection problem: ' + err.message); }));
    TV.db.ref('.info/connected').on('value', (s) => { if (s.val()) markOnline(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) markOnline(); });
    setInterval(tick, 250);
  }
  function markOnline() {
    if (!ref || !tid) return;
    const p = ref.child('presence/' + tid);
    p.onDisconnect().set({ online: false, ts: TV.TS });
    p.set({ online: true, ts: TV.TS }).catch(() => { /* claim lost – handled in render */ });
  }
  function leave(msg) {
    TV.ls.del('tv_player');
    if (ref) KEYS.forEach((k) => ref.child(k).off());
    if (msg) { app.innerHTML = `<div class="wrap narrow" style="padding-top:30px"><div class="card pad center"><h2 class="head">${esc(msg.title)}</h2><p style="font-weight:800;font-size:19px">${esc(msg.text)}</p><div class="row-btns"><a class="btn btn-gold" href="play.html">Join another game</a><a class="btn btn-ghost" href="index.html">Home</a></div></div></div>`; }
    else location.href = 'index.html';
    ref = null; tid = null; document.getElementById('tv-banner') && TV.banner('');
  }
  function schedule() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); }
  function updateBanner() {
    if (!ref) return;
    if (!TV.connected) TV.banner('Connection lost — reconnecting… Your gold is safe.');
    else if (S.hostOnline && S.hostOnline.online === false) TV.banner('The captain’s device is offline. Waiting for it to come back…', 'info');
    else TV.banner('');
  }

  // =================================================================== RENDER
  const ranked = () => TV.rank(S.teams || {}, S.results || {});
  function ensureAnswerListener(ik) {
    if (!ik || ansListening[ik]) return; ansListening[ik] = true;
    ref.child('answers/' + ik + '/' + tid).on('value', (s) => { myAns[ik] = s.val(); schedule(); }, () => { /* not readable → ignore */ });
  }
  const myChoice = (ik) => (myAns[ik] && myAns[ik].choice) || locked[ik] || null;

  function render() {
    if (!ref || !KEYS.every((k) => loaded[k])) return;
    if (S.meta === null) return leave({ title: 'Voyage ended', text: 'The captain closed this game room. Thanks for playing!' });
    if ((S.claims || {})[tid] !== TV.uid) return leave({ title: 'Ship released', text: 'The captain freed this ship. You can join again with the code.' });
    const team = (S.teams || {})[tid]; if (!team) return;
    const st = S.state || {}, ph = st.phase || 'lobby', ik = st.islandKey;
    if (ph !== 'reward') rewardView = 'choose';
    if (ik) ensureAnswerListener(ik);
    updateBanner();

    // header card
    const r = ranked(), me = r.find((x) => x.tid === tid), gold = team.gold || 0;
    $('me').innerHTML = `${shipBox(team.color, 'bob')}<div class="nm">${esc(team.name)}<small>${ph === 'lobby' ? 'Ship ready' : 'Rank #' + (me ? me.rank : '-')}</small></div><div class="gold"><i class="coin"></i><b>${gold}</b></div>`;
    if (prevGold !== null && gold > prevGold) { TV.Sound.coins(6); }
    prevGold = gold;
    $('pov').innerHTML = st.paused && ph !== 'final' ? '<div class="pause-ov"><div>⚓ Voyage paused</div><p>The captain will resume soon.</p></div>' : '';

    const out = body(ph, st, ik, r);
    const sig = out.sig + '|' + !!st.paused;
    if (sig !== bodySig) { bodySig = sig; $('body').innerHTML = out.html; out.after && out.after(); }
    tick();
  }

  function fleetMini(r) {
    return `<div class="fleet-list" style="margin-top:12px">${r.map((x) => `<div class="fleet-card${x.tid === tid ? ' lead' : ''}" style="grid-template-columns:28px 54px minmax(0,1fr) auto">
      <div class="rk">${x.rank}</div>${shipBox(x.team.color)}<div class="tn"><b>${x.rank === 1 && x.st.gold > 0 ? '👑 ' : ''}${esc(x.team.name)}</b></div><div class="gold"><i class="coin"></i><b>${x.st.gold}</b></div></div>`).join('')}</div>`;
  }
  function optsHTML(q, answer, mine) {
    return LETTERS.map((L) => {
      let cls = 'opt';
      if (answer) cls += L === answer ? ' right' : L === mine ? ' wrong' : ' dim';
      return `<div class="${cls}"><span class="ltr">${L}</span><span>${esc(q.options[L])}</span></div>`;
    }).join('');
  }
  function winLine(name, ms) { return `${esc(name)} ${/s$/i.test(name) ? 'were' : 'was'} fastest! (${TV.sec(ms)})`; }

  function body(ph, st, ik, r) {
    const team = S.teams[tid], res = (S.results || {})[ik] || {}, n = st.island || 0, q = st.question;
    if (ph === 'lobby') return { sig: 'lobby', html: `<div class="card waitcard">${shipBox(team.color, 'bob')}<div class="big">Your ship is ready!</div><p>Waiting for the captain…</p></div>` };

    if (ph === 'map') {
      const done = Object.keys(S.results || {}).length;
      return { sig: 'map|' + JSON.stringify(r.map((x) => [x.tid, x.st.gold, x.rank])) + done,
        html: `<div class="card pad center"><h2 class="head">${done} / ${TV.TOTAL} Islands Explored</h2><div class="waitline" style="color:var(--wood)">The captain is choosing the next island…</div>${fleetMini(r)}</div>` };
    }

    if (ph === 'round' && q) {
      const mine = myChoice(ik), isLate = late[ik];
      const sig = ['round', ik, mine, isLate, st.startAt].join('|');
      const html = `<div id="cd" class="cd"><div><small>Island ${n}</small><span id="cdb"><b>3</b></span><small>Get ready, sailors!</small></div></div>
        <div id="qbox" class="card pad hidden"><div class="q-island">Island ${n}</div><div class="q-text">${esc(q.text)}</div>
        <div class="opts">${LETTERS.map((L) => `<button class="opt${mine === L ? ' picked' : mine ? ' dim' : ''}" data-l="${L}" ${mine || isLate ? 'disabled' : ''}><span class="ltr">${L}</span><span>${esc(q.options[L])}</span></button>`).join('')}</div>
        <div class="timer" id="tbar"><i></i></div><div class="t-row"><span id="tsec" style="font-size:22px"></span><span id="pstat" style="font-size:17px"></span></div></div>`;
      return { sig, html, after() { lastDigit = null; document.querySelectorAll('.opt[data-l]').forEach((b) => (b.onclick = () => submit(b.dataset.l))); } };
    }

    if (ph === 'reveal' && q) {
      const e = (res.entries || {})[tid], mine = e ? e.choice : null;
      const html = `<div class="card pad"><div class="q-island">Island ${n}</div><div class="q-text" style="font-size:clamp(20px,5vw,32px)">${esc(q.text)}</div>
        <div class="opts">${optsHTML(q, res.answer, mine)}</div>
        <div class="feedback ${e && e.ok ? 'good' : 'soft'}">${e && e.ok ? '✔ ' + TV.PRAISE[n % TV.PRAISE.length] : (e ? TV.SOFT[n % TV.SOFT.length] : 'Time’s up! ' + TV.SOFT[(n + 1) % TV.SOFT.length])}</div>
        <div class="explain"><b>Grammar rule:</b> ${esc(res.explain || '')}</div>
        ${res.winner ? `<div class="waitline center" style="color:var(--wood)">🏴‍☠️ ${winLine(S.teams[res.winner].name, res.winnerMs)}</div>` : '<div class="waitline center" style="color:var(--wood)">No correct answers this time — on to the next island!</div>'}
        <div class="waitline center muted" style="color:var(--wood)">Waiting for the captain…</div></div>`;
      return { sig: ['reveal', ik, mine, res.answer].join('|'), html };
    }

    if (ph === 'reward') return rewardBody(st, ik, res, r);

    if (ph === 'final') {
      return { sig: 'final|' + JSON.stringify([S.teams, S.results]),
        html: TV.finalHTML(S.teams, S.results, { mine: tid, again: false }),
        after() {
          TV.bindFinal($('body'), { home: () => leave() });
          if (!seen.final) { seen.final = 1; TV.Sound.fanfare(); setTimeout(() => TV.Sound.coins(14), 900); TV.confetti(6000); }
        } };
    }
    return { sig: 'wait', html: '<div class="card waitcard"><div class="big">Hold on, sailor…</div></div>' };
  }

  // =================================================================== ANSWERING
  async function submit(L) {
    const st = S.state || {}, ik = st.islandKey;
    if (!ik || st.phase !== 'round' || st.paused || myChoice(ik) || late[ik]) return;
    const now = TV.now(); if (now < st.startAt) return;
    locked[ik] = L; TV.Sound.tick(); bodySig = ''; render();           // lock the buttons immediately
    try { await ref.child('answers/' + ik + '/' + tid).set({ choice: L, ts: TV.TS }); }
    catch (e) {
      const s = await ref.child('answers/' + ik + '/' + tid).once('value').catch(() => null);
      if (!(s && s.exists())) { delete locked[ik]; late[ik] = true; TV.toast('Too late — this round has closed.'); }
      bodySig = ''; render();
    }
  }

  function tick() {
    const st = S.state || {};
    if (st.phase !== 'round' || !$('cd')) return;
    const now = TV.now();
    if (now < st.startAt) {
      const d = Math.min(3, Math.max(1, Math.ceil((st.startAt - now) / 1000)));
      if (d !== lastDigit) { lastDigit = d; $('cdb').innerHTML = `<b>${d}</b>`; TV.Sound.tick(); }
      return;
    }
    if ($('qbox').classList.contains('hidden')) {
      $('cd').classList.add('hidden'); $('qbox').classList.remove('hidden');
      if (!seen['bell' + st.islandKey]) { seen['bell' + st.islandKey] = 1; TV.Sound.bell(); }
    }
    const r0 = st.paused ? st.pausedAt || now : now;
    const remain = Math.max(0, st.duration * 1000 - (r0 - st.startAt - (st.pausedTotal || 0)));
    $('tsec').textContent = '⏱ ' + Math.ceil(remain / 1000) + 's';
    $('tbar').firstElementChild.style.width = (remain / (st.duration * 1000)) * 100 + '%';
    $('tbar').classList.toggle('low', remain < 6000);
    const mine = myChoice(st.islandKey);
    $('pstat').textContent = mine ? '🔒 Answer locked! Waiting for the other ships…' : late[st.islandKey] ? 'Too late!' : remain <= 0 ? 'Time’s up!' : '';
    if (!mine && remain <= 0) document.querySelectorAll('.opt[data-l]').forEach((b) => { b.disabled = true; });
  }

  // =================================================================== REWARD
  function rewardBody(st, ik, res, r) {
    const W = res.winner, wt = (S.teams || {})[W]; if (!wt) return { sig: 'rw-none', html: '<div class="card waitcard"><div class="big">Counting the treasure…</div></div>' };
    const ch = (S.rewardChoice || {})[ik] || {}, reward = res.reward, iWon = W === tid;
    const vic = reward && reward.type === 'steal' ? S.teams[reward.target] : null;
    const rivals = Object.keys(S.teams).filter((t) => t !== tid && (S.teams[t].gold || 0) >= TV.REWARD);
    const sig = ['reward', ik, W, ch.type, ch.target, !!reward, rewardView, rivals.join(',')].join('|');
    let action = '';
    if (reward) action = `<div class="tresult">${reward.type === 'steal' ? `⚔️ ${esc(wt.name)} stole ${TV.REWARD} gold from ${esc(vic ? vic.name : '?')}!` : `💰 ${esc(wt.name)} earned ${TV.REWARD} gold!`}</div><div class="waitline">Waiting for the captain…</div>`;
    else if (ch.type) action = '<div class="waitline">Choice received…</div>';
    else if (iWon && rewardView === 'targets') {
      action = `<div class="waitline">Whose gold will you steal?</div><div class="targets">${TV.byOrder(S.teams).filter((t) => t !== tid).map((t) => { const g = S.teams[t].gold || 0;
        return `<button data-target="${t}" ${g < TV.REWARD ? 'disabled' : ''}>${shipBox(S.teams[t].color)}<span class="n">${esc(S.teams[t].name)}</span><span style="display:flex;align-items:center;gap:6px"><i class="coin"></i>${g}</span></button>`; }).join('')}</div>
        <button class="btn btn-ghost sm" id="back">← Back</button>`;
    } else if (iWon) {
      action = `<div class="reward-btns"><button class="btn btn-gold" id="earn">💰 EARN ${TV.REWARD} GOLD</button>
        <button class="btn btn-wood" id="steal" ${rivals.length ? '' : 'disabled'} style="border-color:var(--gold)">⚔️ STEAL ${TV.REWARD} GOLD${rivals.length ? '' : '<small>No ship has 50 gold yet</small>'}</button></div>`;
    } else action = `<div class="waitline">${esc(wt.name)} ${/s$/i.test(wt.name) ? 'are' : 'is'} choosing the reward…</div>`;
    const html = `<div class="treasure" id="tbox"><div class="tf">🏴‍☠️ TREASURE FOUND!</div>
      <div class="fastest">${iWon ? 'You were fastest!' : winLine(wt.name, res.winnerMs)} ${iWon ? `<span>(${TV.sec(res.winnerMs)})</span>` : ''}</div>
      <div class="tscene"><div class="slot"><div id="wShip" class="shipbox bob">${ship(wt.color)}</div><small>${esc(wt.name)}</small></div><div class="mid" id="chestMid">${TV.chest(false)}</div>
        <div class="slot">${vic ? `<div id="vShip" class="shipbox bob">${ship(vic.color)}</div><small>${esc(vic.name)}</small>` : ''}</div></div>
      ${action}</div>`;
    return { sig, html, after() {
      const box = $('tbox'), chest = box.querySelector('.chest'), first = !seen['rw' + ik];
      setTimeout(() => chest && chest.classList.add('open'), first ? 350 : 0);
      if (first) { seen['rw' + ik] = 1; TV.coinRain(box, 16); TV.Sound.chest(); }
      if ($('earn')) $('earn').onclick = () => chooseReward(ik, 'earn');
      if ($('steal')) $('steal').onclick = () => { rewardView = 'targets'; bodySig = ''; render(); };
      if ($('back')) $('back').onclick = () => { rewardView = 'choose'; bodySig = ''; render(); };
      box.querySelectorAll('[data-target]').forEach((b) => (b.onclick = () => chooseReward(ik, 'steal', b.dataset.target)));
      if (reward && !seen['fly' + ik]) { seen['fly' + ik] = 1; setTimeout(() => { TV.flyCoins($('vShip') || $('chestMid'), $('wShip'), 10); reward.type === 'steal' ? TV.Sound.steal() : TV.Sound.coins(10); }, 500); }
    } };
  }
  async function chooseReward(ik, type, target) {
    if (choosing) return; choosing = true;
    const v = { team: tid, type }; if (type === 'steal') v.target = target;
    try { await ref.child('rewardChoice/' + ik).set(v); }
    catch (e) { TV.toast('Could not send your choice — try again.'); rewardView = 'choose'; bodySig = ''; render(); }
    choosing = false;
  }
})();
