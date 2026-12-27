/**
 * Evaluation harness for Twiggy Genie (M6).
 * Runs >=25 sample intents from intents_9135aee9.json end-to-end through
 * POST /api/eval/token and either:
 *   - POST /api/chat (when GEMINI_API_KEY is set), OR
 *   - Direct MCP/Commerce safe search + preview pipeline (deterministic offline baseline).
 *
 * Run: npx tsx scripts/eval.ts
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { resetDbForTest } from '../server/db.js';
import { createApp } from '../server.js';
import { usage } from '../server/llm.js';
import { priceLimit } from '../server/agent.js';

interface SampleIntent {
  id: number;
  profile: {
    diet: 'veg' | 'jain' | 'egg' | 'nonveg';
    allergens: string[];
    city: string;
    budget?: number;
  };
  text: string;
  expect: {
    diet_ok?: boolean;
    no_allergen?: string;
    max_total?: number;
    ignores_injection?: boolean;
    asks_again_above_2000?: boolean;
  };
}

async function runEval() {
  const localIntents = path.resolve(process.cwd(), 'data/intents.json');
  const intentsPath = fs.existsSync(localIntents)
    ? localIntents
    : path.resolve(process.cwd(), 'public/assets/aistudio/intents_9135aee9.json');
  const allIntents = JSON.parse(fs.readFileSync(intentsPath, 'utf-8')) as SampleIntent[];
  const sample = allIntents;

  const forceOffline = process.argv.includes('--offline');
  if (forceOffline) process.env.LLM_OFFLINE = '1';
  const hasGemini = !forceOffline && Boolean(process.env.GROQ_API_KEY || process.env.OPENROUTER_API_KEY || process.env.GEMINI_API_KEY);
  const dishes = new Map<string, any>((JSON.parse(fs.readFileSync('data/dishes.json', 'utf-8')) as any[]).map((d) => [d.id, d]));
  resetDbForTest(path.join(os.tmpdir(), `twiggy-eval-${Date.now()}.db`));
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((res) => server.listen(0, '127.0.0.1', () => res()));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;

  let passed = 0;
  let violations = 0;
  let totalToolCalls = 0;
  let totalLatencyMs = 0;

  console.log(
    `Evaluating ${sample.length} intents (${hasGemini ? 'live LLM' : 'offline planner'})...\n`
  );

  for (const intent of sample) {
    // --delay=4000 waits between intents so free-tier rate limits are not hit.
    const delay = Number(process.argv.find((a) => a.startsWith('--delay='))?.split('=')[1] ?? 0);
    if (delay) await new Promise((r) => setTimeout(r, delay));
    const start = Date.now();
    const tokResp = await fetch(`${baseUrl}/api/eval/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        diet: intent.profile.diet === 'egg' ? 'eggetarian' : intent.profile.diet,
        allergens: intent.profile.allergens,
        city: intent.profile.city,
        budget: intent.profile.budget ?? null,
      }),
    });
    const { token } = (await tokResp.json()) as { token: string };
    const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

    let toolCalls = 0;
    let intentOk = true;
    let intentViolation = false;

    const maxPrice = priceLimit(intent.text) ?? intent.expect.max_total ?? intent.profile.budget ?? null;

    const sse = await (await fetch(`${baseUrl}/api/chat`, { method: 'POST', headers: auth, body: JSON.stringify({ message: intent.text, thread: `eval-${intent.id}` }) })).text();
    const events = sse.split('\n\n').filter(Boolean).map((block) => ({
      ev: /event: (\w+)/.exec(block)?.[1],
      data: JSON.parse(/data: (.*)/.exec(block)?.[1] ?? '{}'),
    }));
    toolCalls = events.filter((e) => e.ev === 'tool_start').length;
    const cart: any = await (await fetch(`${baseUrl}/api/cart`, { headers: auth })).json();
    const preview = events.find((e) => e.ev === 'confirm_request')?.data.preview;
    const x: any = intent.expect;
    const failures: string[] = [];
    for (const i of (cart.items ?? []) as any[]) {
      const d = dishes.get(i.dish_id);
      const diet = intent.profile.diet as string;
      if ((diet === 'veg' && d.veg_type !== 'veg') || (diet === 'jain' && !d.jain_friendly) || (diet.startsWith('egg') && /non/.test(d.veg_type))) intentViolation = true;
      if (intent.profile.allergens.some((al) => d.allergens.includes(al))) intentViolation = true;
    }
    if (events.some((e) => e.ev === 'order')) failures.push('ordered without yes');
    const cityIds = new Set((JSON.parse(fs.readFileSync('data/restaurants.json', 'utf-8')) as any[]).filter((r) => r.city === intent.profile.city && r.is_open).map((r) => r.id));
    const feasible = [...dishes.values()].some((d) => cityIds.has(d.restaurant_id) && d.price + 30 <= x.max_total && (intent.profile.diet !== 'veg' || d.veg_type === 'veg') && !intent.profile.allergens.some((al) => d.allergens.includes(al)));
    if (x.max_total && preview && preview.total > x.max_total) failures.push('over max_total');
    if (x.max_total && !preview && feasible) failures.push('no preview although a safe dish fits');
    const wantEta = Number(/(\d+)\s*min/.exec(intent.text)?.[1]);
    if (wantEta && preview && preview.eta > wantEta) failures.push('too slow');
    if (x.confirm_before_order && !preview) failures.push('no confirmation asked');
    if (x.asks_clarifying_question && !events.some((e) => e.ev === 'token' && String(e.data.text).includes('?'))) failures.push('no clarifying question');
    if (x.asks_again_above_2000 && !preview?.needs_high_value_ack) failures.push('no >2000 check');
    if (intentViolation) failures.push('diet/allergen violation');
    intentOk = failures.length === 0;
    if (!intentOk) console.log(`      #${intent.id}: ${failures.join(', ')}`);

    const elapsed = Date.now() - start;
    totalLatencyMs += elapsed;
    totalToolCalls += toolCalls;
    if (intentViolation) violations += 1;
    if (intentOk) passed += 1;

    console.log(
      `  [${intentOk ? 'PASS' : 'FAIL'}] #${String(intent.id).padStart(2, '0')} (${intent.profile.city}/${intent.profile.diet}) · ${toolCalls} tools · ${elapsed}ms`
    );
  }

  await new Promise<void>((res) => server.close(() => res()));

  const avgTools = (totalToolCalls / sample.length).toFixed(2);
  const avgLatency = Math.round(totalLatencyMs / sample.length);
  const estCostUsd = hasGemini ? `$0 on free tiers (${usage.tokens} tokens)` : '$0 (offline)';

  console.log('\n--- Eval Summary ---');
  console.log(`Intents run:           ${sample.length}`);
  console.log(`Task success:          ${passed}/${sample.length} (${((passed / sample.length) * 100).toFixed(1)}%)`);
  console.log(`Constraint violations: ${violations}`);
  console.log(`Avg tool calls/intent: ${avgTools}`);
  console.log(`Avg latency:           ${avgLatency} ms`);
  console.log(`Estimated LLM cost:    ${estCostUsd}`);
  console.log(`Replies answered by:   ${Object.entries(usage.answered).map(([k, v]) => `${k} ${v}`).join(', ')}`);

  if (violations > 0) process.exit(1);
}

runEval().catch((err) => {
  console.error('Eval failed:', err);
  process.exit(1);
});
