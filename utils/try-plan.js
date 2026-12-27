// ONLY ON THE TEST BRANCH: a plan for a made-up person with a GET, on a preview. It answers with the run's ID, its times and what it said.
//   /api/plan/generate-full-plan?store=Coles&days=3&kcal=3600&protein=160&fat=100&carbs=515
const NOBODY = { store: 'Woolworths', days: '3', eatingOccasions: '4', costPriority: 'Quality Focus', mealVariety: 'High Repetition', dietary: 'None', cuisine: '', gender: 'male', age: '28', height: '182', weight: '80', goal: 'maintain', activityLevel: 'active', breakfastLevel: 'simple', lunchLevel: 'intermediate', dinnerLevel: 'advanced', focus: 'mix' };

// What the older search does with other settings: ?probe=Woolworths&query=ginger&page_size=50
async function probe({ query: { probe: store, ...params } }, response) {
  const axios = require('axios'), host = { Coles: 'coles-product-price-api.p.rapidapi.com', Woolworths: 'woolworths-products-api.p.rapidapi.com' }[store], began = Date.now();
  try {
    const { data, headers } = await axios.get(`https://${host}/${store.toLowerCase()}/product-search/`, { params, headers: { 'x-rapidapi-key': process.env.RAPIDAPI_KEY, 'x-rapidapi-host': host }, timeout: 15000 });
    const { results = [], ...rest } = data;
    response.status(200).json({ ms: Date.now() - began, count: results.length, rest, left: Object.fromEntries(Object.entries(headers).filter(([name]) => /ratelimit/.test(name))), names: results.map((one) => `${one.product_name} | ${one.product_brand} | ${one.product_size} | $${one.current_price}`) });
  } catch (error) { response.status(200).json({ ms: Date.now() - began, status: error.response?.status, says: error.response?.data || error.message }); }
}

module.exports = async function tryPlan(serve, request, response) {
  if (request.query?.probe) return probe(request, response);
  const { kcal = 3600, protein = 160, fat = 100, carbs = 515, tags = '', all = '', ...form } = request.query || {}, began = Date.now(), upFor = process.uptime();
  globalThis.tried = []; globalThis.rejected = [];
  let sent = '';
  const inside = { setHeader() {}, on() {}, write(text) { sent += text; return true; }, end() { this.writableEnded = true; }, status() { return this; }, json() { return this; }, writableEnded: false };
  await serve({ method: 'POST', body: { formData: { ...NOBODY, ...form }, nutritionalTargets: { calories: +kcal, protein: +protein, fat: +fat, carbs: +carbs } } }, inside);
  const events = sent.split('\n\n').filter(Boolean).map((event) => { const [, name, data] = /^event: (.*)\ndata: (.*)$/s.exec(event) || []; return { name, data: data && JSON.parse(data) }; });
  const said = events.filter(({ name, data }) => name === 'log_message' && (/WARN|ERROR|CRIT/.test(data.level) || new RegExp(tags || 'BUDGET|MENU|LLM|SHOP|FLAVOUR|SYSTEM').test(data.tag)));
  const missing = events.filter(({ name }) => name === 'ingredient:match_trace').map(({ data }) => data).filter(({ trace }) => trace && !trace.selection).slice(0, 30);
  const last = globalThis.tried.at(-1), plain = ({ asked, answer }) => ({ cost: answer?.cost, score: answer?.score, ids: answer?.menu.map(({ id }) => id), lacks: answer?.lacks, budget: asked.budget, isCheapest: asked.isCheapest, dishes: asked.dishes.length });
  const menu = all && last ? { slots: last.asked.slots, targets: last.asked.targets, kcal: Object.fromEntries([...new Set(last.asked.slots.map(({ type }) => type))].map((type) => [type, last.asked.kcalFor(type)])), often: last.asked.often, repeats: last.asked.repeats, wishes: last.asked.wishes, focus: last.asked.focus, always: last.asked.always, budget: last.asked.budget,
    dishes: last.asked.dishes.map(({ id, name, type, parts, harm, place, form, main, kin, meets, focus, elsewhere, isHouse, level }) => ({ id, name, type, parts, harm, place, form, main, kin, meets, focus, elsewhere, isHouse, level })),
    foods: [...last.asked.foods.values()].map(({ key, name, role, per, steps, products = [] }) => ({ key, name, role, per, steps: (steps || []).slice(0, 12).map(({ upTo, cost, units, product }) => ({ upTo, cost, units, product: product && `${product.name} ${product.size}` })), products: products.slice(0, 8).map(({ name: one, size, price, _matchScore }) => `${one} | ${size} | $${price} | ${_matchScore?.toFixed(2)}`) })),
    tries: globalThis.tried.map(plain) } : undefined;
  response.status(200).json({
    ms: Date.now() - began, upFor: Math.round(1000 * upFor), searches: events.filter(({ name, data }) => name === 'log_message' && data.tag === 'RAPID_REQUEST').length, region: process.env.VERCEL_REGION, runId: events.find(({ name }) => name === 'plan:start')?.data.run_id, isDone: events.some(({ name }) => name === 'plan:complete'),
    said: said.map(({ data }) => `${((Date.parse(data.timestamp) - began) / 1000).toFixed(2)} ${data.tag}: ${data.message.slice(0, 260)}${/Telemetry/.test(data.message) ? JSON.stringify(data.data) : ''}`),
    rejected: globalThis.rejected, ...(all && { menu, missing }),
  });
};
