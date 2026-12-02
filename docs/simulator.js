/* UI and animation only; pull rules live in pull-engine.js. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id), storageKey = 'wuwa-pull-session-v1';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let session, busy = false, animation;
  const labels = {signal: 'Resonance signal', featured: 'Featured Resonator', 'off-banner': 'Off-banner Resonator'};
  try {
    const saved = localStorage.getItem(storageKey);
    session = saved ? JSON.parse(saved) : PullSession.createSession();
    PullSession.validateSession(session);
  } catch {
    session = PullSession.createSession();
    $('save-status').textContent = 'A saved session could not be loaded. Starting fresh.';
  }
  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(session)); $('save-status').textContent = 'Session progress saves in this browser.'; }
    catch { $('save-status').textContent = 'Browser storage is unavailable. Progress lasts until you leave this page.'; }
  }
  function syncForm() {
    const form = $('new-session');
    for (const key of ['pity', 'seed', 'softStart', 'step']) form.elements[key].value = session.settings[key];
    for (const key of ['guaranteed', 'soft']) form.elements[key].checked = session.settings[key];
  }
  function render() {
    $('session-metrics').innerHTML = [['Total pulls', session.total], ['Five-stars', session.fiveStars], ['Featured copies', session.featured], ['Off-banner', session.fiveStars - session.featured]].map(([label,value]) => `<div><span>${label}</span><strong>${value.toLocaleString()}</strong></div>`).join('');
    $('pity-value').textContent = session.pity;
    $('pity-fill').style.width = `${session.pity / 80 * 100}%`;
    $('guarantee-label').textContent = session.guaranteed ? 'Next five-star: guaranteed featured' : 'Next five-star: 50/50';
    $('guarantee-label').classList.toggle('is-guaranteed', session.guaranteed);
    const chance = probabilities(session.settings)[session.pity];
    $('next-rate').textContent = `Next pull: ${(chance * 100).toFixed(2)}% five-star chance. Five-star within ${80 - session.pity} pulls.`;
    $('model-label').textContent = session.settings.soft ? 'Illustrative soft pity' : 'Simplified model';
    $('history-empty').hidden = session.history.length > 0;
    $('history-table').hidden = session.history.length === 0;
    $('history-rows').innerHTML = session.history.slice().reverse().map(item => `<tr class="history-${item.kind}"><td>${item.pull}</td><td>${labels[item.kind]}${item.wasGuaranteed ? ' · guaranteed' : ''}</td><td>${item.atPity}</td></tr>`).join('');
  }
  function card(item) {
    const element = document.createElement('div');
    element.className = `signal-card rarity-${item.kind}`;
    const fiveStar = item.kind !== 'signal';
    element.innerHTML = `<span class="card-number">#${item.pull}</span><span class="card-symbol" aria-hidden="true">${fiveStar ? '✦' : '◇'}</span><span class="card-stars">${fiveStar ? '★★★★★' : 'SIGNAL'}</span><strong>${labels[item.kind]}</strong><span class="card-detail">${fiveStar ? (item.wasGuaranteed ? 'Guaranteed featured' : item.kind === 'featured' ? '50/50 won' : 'Featured guarantee activated') : 'Non-five-star result'}</span><span class="card-pity">Pity ${item.atPity}</span>`;
    return element;
  }
  function showCards(items, animated = false) {
    const container = $('reveals'); container.replaceChildren();
    container.classList.toggle('single-reveal', items.length === 1);
    container.hidden = false;
    for (const item of items) { const element = card(item); if (animated) element.classList.add('unrevealed'); container.append(element); }
  }
  function pause(ms, signal) {
    if (signal.aborted) return Promise.resolve();
    return new Promise(resolve => {
      const finish = () => { clearTimeout(timer); signal.removeEventListener('abort', finish); resolve(); };
      const timer = setTimeout(finish, ms); signal.addEventListener('abort', finish, {once:true});
    });
  }
  function setBusy(value) {
    busy = value;
    for (const id of ['pull-one','pull-ten']) $(id).disabled = value;
    for (const element of $('new-session').elements) element.disabled = value;
    $('stage').setAttribute('aria-busy', String(value));
    $('skip').hidden = !value;
  }
  async function convene(count) {
    if (busy) return;
    let batch;
    try { batch = PullSession.pullBatch(session, count); }
    catch { $('pull-status').textContent = 'Unable to generate pulls. Start a new session to try again.'; return; }
    session = batch.state; save(); setBusy(true);
    animation = new AbortController();
    const {signal} = animation, stage = $('stage');
    stage.scrollIntoView({behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'start'});
    const rarity = batch.results.some(r => r.kind === 'featured') ? 'featured' : batch.results.some(r => r.kind === 'off-banner') ? 'off-banner' : 'signal';
    stage.dataset.rarity = rarity;
    const instant = $('instant').checked || reducedMotion.matches;
    try {
      $('reveals').hidden = true; $('stage-message').hidden = true;
      $('pull-status').textContent = `Tuning ${count === 1 ? 'one signal' : 'ten signals'}…`;
      if (!instant) { stage.classList.add('is-convening'); await pause(1500, signal); }
      stage.classList.remove('is-convening'); stage.classList.add('has-results');
      showCards(batch.results, !instant && !signal.aborted);
      const cards = [...$('reveals').children];
      for (const element of cards) {
        element.classList.remove('unrevealed');
        if (!instant && !signal.aborted) { element.classList.add('card-reveal'); await pause(count === 1 ? 500 : 110, signal); }
      }
      const featured = batch.results.filter(r => r.kind === 'featured').length;
      const fiveStars = batch.results.filter(r => r.kind !== 'signal').length;
      $('pull-status').textContent = `${count} ${count === 1 ? 'pull' : 'pulls'} revealed · ${fiveStars} five-star${fiveStars === 1 ? '' : 's'} · ${featured} featured. ${session.guaranteed ? 'Your next five-star is guaranteed featured.' : 'Your next five-star is a 50/50.'}`;
    } finally {
      const skippedWithFocus = document.activeElement === $('skip');
      stage.classList.remove('is-convening'); render(); setBusy(false); animation = null;
      if (skippedWithFocus) $(count === 1 ? 'pull-one' : 'pull-ten').focus({preventScroll:true});
    }
  }
  $('pull-one').addEventListener('click', () => convene(1));
  $('pull-ten').addEventListener('click', () => convene(10));
  $('skip').addEventListener('click', () => animation?.abort());
  reducedMotion.addEventListener('change', event => { if (event.matches) animation?.abort(); });
  $('new-session').addEventListener('submit', event => {
    event.preventDefault(); if (busy || !$('new-session').reportValidity()) return;
    const data = new FormData(event.currentTarget), settings = {};
    for (const key of ['pity','seed','softStart','step']) settings[key] = Number(data.get(key));
    settings.guaranteed = data.has('guaranteed'); settings.soft = data.has('soft');
    try { session = PullSession.createSession(settings); }
    catch (error) { $('pull-status').textContent = error.message; return; }
    save(); render(); $('reveals').hidden = true; $('reveals').replaceChildren();
    $('stage').classList.remove('has-results'); $('stage').dataset.rarity = 'signal';
    $('stage-message').hidden = false; $('session-details').open = false;
    $('pull-status').textContent = 'New session ready. Your counters and history have been cleared.';
  });
  syncForm(); render();
  if (session.history.length) $('pull-status').textContent = `Session restored · ${session.total.toLocaleString()} pulls so far. Ready to continue.`;
})();
