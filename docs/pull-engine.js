/* Stateful single-session pulls. Uses the same five-star model as pull stats. */
(function (root) {
  'use strict';
  const core = typeof module !== 'undefined' ? require('./engine.js') : {validate, probabilities, randomGenerator};
  function createSession(options) {
    const settings = {
      pity: 0, guaranteed: false, seed: 42, soft: false, softStart: 66, step: 6,
      ...options, budget: 0, copies: 1, runs: 1,
    };
    core.validate(settings);
    if (typeof settings.guaranteed !== 'boolean' || typeof settings.soft !== 'boolean') throw new Error('Invalid session settings.');
    return {
      version: 1, settings, rngState: settings.seed, pity: settings.pity,
      guaranteed: settings.guaranteed, total: 0, fiveStars: 0, featured: 0, history: [],
    };
  }
  function validateSession(state) {
    if (!state || state.version !== 1) throw new Error('Invalid saved session.');
    core.validate(state.settings);
    for (const key of ['total', 'fiveStars', 'featured', 'rngState', 'pity']) {
      if (!Number.isSafeInteger(state[key]) || state[key] < 0) throw new Error('Invalid saved session.');
    }
    if (state.pity > 79 || state.rngState > 4294967295 || typeof state.guaranteed !== 'boolean' ||
        typeof state.settings.guaranteed !== 'boolean' || typeof state.settings.soft !== 'boolean' ||
        state.featured > state.fiveStars || state.fiveStars > state.total ||
        !Array.isArray(state.history) || state.history.length > 200) throw new Error('Invalid saved session.');
    for (const item of state.history) {
      if (!item || !['signal', 'featured', 'off-banner'].includes(item.kind) ||
          !Number.isSafeInteger(item.pull) || item.pull < 1 || item.pull > state.total ||
          !Number.isInteger(item.atPity) || item.atPity < 1 || item.atPity > 80) throw new Error('Invalid saved history.');
    }
  }
  function pullBatch(previous, count) {
    validateSession(previous);
    if (count !== 1 && count !== 10) throw new Error('Choose one or ten pulls.');
    const state = {...previous, history: previous.history.slice()};
    const rates = core.probabilities(state.settings), random = core.randomGenerator(state.rngState), results = [];
    for (let i = 0; i < count; i++) {
      const atPity = state.pity + 1, fiveStar = random() < rates[state.pity];
      let kind = 'signal', wasGuaranteed = false;
      state.total++;
      if (fiveStar) {
        wasGuaranteed = state.guaranteed;
        const featured = state.guaranteed || random() < .5;
        kind = featured ? 'featured' : 'off-banner';
        state.pity = 0; state.guaranteed = !featured; state.fiveStars++;
        if (featured) state.featured++;
      } else state.pity++;
      const item = {pull: state.total, kind, atPity, wasGuaranteed};
      results.push(item); state.history.push(item);
    }
    state.history = state.history.slice(-200);
    state.rngState = random.getState();
    return {state, results};
  }
  const api = {createSession, validateSession, pullBatch};
  if (typeof module !== 'undefined') module.exports = api;
  else root.PullSession = api;
})(typeof window !== 'undefined' ? window : globalThis);
