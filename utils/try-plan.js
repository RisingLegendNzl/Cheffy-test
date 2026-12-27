// ONLY ON THE TEST BRANCH: a plan for a made-up person with a GET, on a preview. It answers with the run's ID, its times and what it said.
//   /api/plan/generate-full-plan?store=Coles&days=3&kcal=3600&protein=160&fat=100&carbs=515
const NOBODY = { store: 'Woolworths', days: '3', eatingOccasions: '4', costPriority: 'Quality Focus', mealVariety: 'High Repetition', dietary: 'None', cuisine: '', gender: 'male', age: '28', height: '182', weight: '80', goal: 'maintain', activityLevel: 'active', breakfastLevel: 'simple', lunchLevel: 'intermediate', dinnerLevel: 'advanced', focus: 'mix' };

module.exports = async function tryPlan(serve, request, response) {
  const { kcal = 3600, protein = 160, fat = 100, carbs = 515, tags = '', ...form } = request.query || {}, began = Date.now();
  let sent = '';
  const inside = { setHeader() {}, on() {}, write(text) { sent += text; return true; }, end() { this.writableEnded = true; }, status() { return this; }, json() { return this; }, writableEnded: false };
  await serve({ method: 'POST', body: { formData: { ...NOBODY, ...form }, nutritionalTargets: { calories: +kcal, protein: +protein, fat: +fat, carbs: +carbs } } }, inside);
  const events = sent.split('\n\n').filter(Boolean).map((event) => { const [, name, data] = /^event: (.*)\ndata: (.*)$/s.exec(event) || []; return { name, data: data && JSON.parse(data) }; });
  const said = events.filter(({ name, data }) => name === 'log_message' && (/WARN|ERROR|CRIT/.test(data.level) || new RegExp(tags || 'BUDGET|MENU|LLM|SHOP|FLAVOUR|SYSTEM').test(data.tag)));
  response.status(200).json({
    ms: Date.now() - began, region: process.env.VERCEL_REGION, runId: events.find(({ name }) => name === 'plan:start')?.data.run_id, isDone: events.some(({ name }) => name === 'plan:complete'),
    said: said.map(({ data }) => `${((Date.parse(data.timestamp) - began) / 1000).toFixed(2)} ${data.tag}: ${data.message.slice(0, 260)}${/Telemetry/.test(data.message) ? JSON.stringify(data.data) : ''}`),
  });
};
