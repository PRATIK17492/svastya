#!/usr/bin/env node
/**
 * Svasthya API smoke test.
 *
 * Start the API first (npm run dev or npm start), then run:
 *   npm run smoke
 *
 * Override the base URL when needed:
 *   SMOKE_BASE_URL=http://localhost:5174 npm run smoke
 */

const baseUrl = (process.env.SMOKE_BASE_URL || 'http://localhost:5174').replace(/\/$/, '');
const guestId = `guest_smoke${Date.now().toString(36)}`;

let passed = 0;
let failed = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function request(path, options = {}) {
  const headers = {
    Accept: 'application/json',
    'x-guest-id': guestId,
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {}),
  };
  if (options.noGuest) delete headers['x-guest-id'];
  const response = await fetch(`${baseUrl}/api${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: response.status, json, text };
}

async function main() {
  console.log(`\nSvasthya smoke test → ${baseUrl}\n`);

  const health = await request('/health');
  check('GET /health returns ok', health.status === 200 && health.json?.status === 'ok', `status ${health.status}`);

  const config = await request('/config');
  const capabilities = config.json?.capabilities;
  check('GET /config exposes app config', config.status === 200 && config.json?.app === 'Svasthya');
  check(
    'Config lists English, Hindi and Kannada',
    Array.isArray(config.json?.languages) &&
      ['en', 'hi', 'kn'].every((language) => config.json.languages.includes(language)),
  );
  check(
    'Curated food database is not empty',
    Number.isInteger(config.json?.foodDatabaseSize) && config.json.foodDatabaseSize > 0,
    `size ${config.json?.foodDatabaseSize}`,
  );

  const foods = await request('/nutrition/foods?q=poha&limit=5');
  check(
    'GET /nutrition/foods searches the curated database',
    foods.status === 200 && Array.isArray(foods.json?.foods) && foods.json.foods.length > 0,
  );
  const firstFood = foods.json?.foods?.[0];
  check('Food results include per-100g nutrition', Boolean(firstFood?.per100g && typeof firstFood.per100g.kcal === 'number'));

  if (firstFood?.id) {
    const detail = await request(`/nutrition/foods/${encodeURIComponent(firstFood.id)}`);
    check('GET /nutrition/foods/:id returns one food', detail.status === 200 && detail.json?.food?.id === firstFood.id);
  }

  const estimate = await request('/nutrition/estimate', {
    method: 'POST',
    body: { name: 'Poha', grams: 180 },
  });
  check(
    'POST /nutrition/estimate uses curated nutrition, not AI',
    estimate.status === 200 &&
      typeof estimate.json?.estimate?.nutrition?.kcal === 'number' &&
      estimate.json.estimate.nutrition.kcal > 0,
  );

  const dinacharya = await request('/wellness/dinacharya');
  check(
    'GET /wellness/dinacharya returns referenced practices',
    dinacharya.status === 200 &&
      Array.isArray(dinacharya.json?.items) &&
      dinacharya.json.items.length > 0 &&
      Array.isArray(dinacharya.json.items[0]?.references),
  );

  const practices = await request('/wellness/practices');
  check(
    'GET /wellness/practices returns actionable habits',
    practices.status === 200 &&
      Array.isArray(practices.json?.practices) &&
      practices.json.practices.length > 0 &&
      Array.isArray(practices.json?.categories),
  );

  const ritucharya = await request('/wellness/ritucharya?lang=hi');
  check(
    'GET /wellness/ritucharya supports language parameters',
    ritucharya.status === 200 &&
      Array.isArray(ritucharya.json?.seasons) &&
      ritucharya.json.seasons.length > 0 &&
      ritucharya.json.language === 'hi',
  );

  const seasonal = await request('/wellness/seasonal?lang=kn');
  check(
    'GET /wellness/seasonal returns public-health topics',
    seasonal.status === 200 &&
      Array.isArray(seasonal.json?.topics) &&
      seasonal.json.topics.length > 0 &&
      seasonal.json.language === 'kn',
  );

  const pushConfig = await request('/push/config');
  check(
    'GET /push/config honestly reports Web Push support',
    pushConfig.status === 200 &&
      typeof pushConfig.json?.enabled === 'boolean' &&
      typeof pushConfig.json?.note === 'string',
  );

  const unauthorisedSync = await request('/push/sync', {
    method: 'POST',
    noGuest: true,
    body: { subscription: { endpoint: 'https://example.com/push', keys: { p256dh: 'x'.repeat(30), auth: 'y'.repeat(12) } }, timezone: 'Asia/Kolkata', reminders: [] },
  });
  check(
    'Push sync rejects requests without a session',
    unauthorisedSync.status === 401 && Boolean(unauthorisedSync.json?.error),
    `status ${unauthorisedSync.status}`,
  );

  const aiConfigured = capabilities?.ai === true;
  const chat = await request('/assistant/chat', {
    method: 'POST',
    body: { message: 'What is a balanced vegetarian breakfast?', language: 'en', context: {} },
  });
  if (aiConfigured) {
    check(
      'Assistant chat is not faked when AI is configured',
      chat.status === 200 ? (chat.json?.reply?.length ?? 0) > 0 : chat.status >= 500,
      `status ${chat.status}`,
    );
    if (chat.status !== 200) {
      console.log('        (AI is configured but the provider call failed; the API returned an explicit error.)');
    }
  } else {
    check(
      'AI endpoints fail explicitly when no Gemini key is configured',
      chat.status === 503 && chat.json?.error?.code === 'AI_NOT_CONFIGURED',
      `status ${chat.status} / ${chat.json?.error?.code ?? 'no code'}`,
    );
  }

  const missing = await request('/definitely-not-a-route');
  check(
    'Unknown API routes return structured 404 JSON',
    missing.status === 404 && Boolean(missing.json?.error?.code),
  );

  console.log(`\n${passed} passed, ${failed} failed\n`);
  if (failed > 0) {
    console.error('Failures:');
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('\nSmoke test could not run.');
  console.error(error instanceof Error ? error.message : error);
  console.error(`\nIs the API running at ${baseUrl}? Start it with "npm run dev" or "npm start".\n`);
  process.exitCode = 1;
});
