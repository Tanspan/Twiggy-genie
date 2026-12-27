/** Requirement checks (M1-M3, M5, G2, G3) over real HTTP and MCP. No AI keys needed. */
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { ensureSeeded, resetDbForTest } from '../server/db.js';
import { createApp } from '../server.js';

const db = resetDbForTest(path.join(os.tmpdir(), `twiggy-req-${Date.now()}.db`));
ensureSeeded(db);
const server = http.createServer(createApp());
await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

async function api(url: string, token?: string, body?: unknown, method = body ? 'POST' : 'GET') {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: (await res.json()) as any };
}
const newUser = async (profile: object) => (await api('/api/eval/token', undefined, { city: 'Bengaluru', allergens: [], diet: 'nonveg', ...profile })).json.token as string;

async function mcp(token: string, headers: Record<string, string> = {}) {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}`, ...headers } } }));
  return client;
}
const tool = async (c: Client, name: string, args: Record<string, unknown> = {}) => {
  const res: any = await c.callTool({ name, arguments: args });
  return res.isError ? { error: String(res.content[0].text) } : (res.structuredContent as any);
};
const age = (orderId: number, seconds: number) => db.prepare('UPDATE orders SET placed_at = placed_at - ? WHERE id = ?').run(seconds, orderId);
const pass = (name: string) => console.log(`  PASS  ${name}`);

// M1
const email = 'req@example.com';
const signup = await api('/api/signup', undefined, { email, password: 'secret123', diet: 'jain', allergens: ['groundnut'], city: 'Pune', budget: 450, address: 'Flat 4, FC Road, Pune' });
assert.equal(signup.status, 200, JSON.stringify(signup.json));
assert.equal((await api('/api/login', undefined, { email, password: 'wrong' })).status, 401);
const login = await api('/api/login', undefined, { email, password: 'secret123' });
const profile = (await api('/api/profile', login.json.token)).json;
assert.equal(profile.diet, 'jain');
assert.deepEqual(profile.allergens, ['peanut']);
assert.equal((await api('/api/profile')).status, 401);
pass('M1 sign up, log in, saved profile, no access without login');

// M3: all eight tools
const token = await newUser({});
const c = await mcp(token);
const listed = (await c.listTools()).tools;
assert.equal(listed.length, 8);
assert.ok(listed.every((t) => t.inputSchema && t.outputSchema));
const found = (await tool(c, 'search_restaurants', { max_price: 400 })).restaurants;
const dish = found[0].dishes[0];
assert.ok((await tool(c, 'get_menu', { restaurant_id: found[0].id })).dishes.length);
assert.equal((await tool(c, 'add_to_cart', { dish_id: dish.id, qty: 1 })).items.length, 1);
assert.equal((await tool(c, 'view_cart')).total, dish.price + 30);
assert.ok((await tool(c, 'place_order', { confirmation_id: 'made-up' })).error);
const preview = await tool(c, 'preview_order');
await tool(c, 'add_to_cart', { dish_id: dish.id, qty: 2 });
assert.match((await tool(c, 'place_order', { confirmation_id: preview.confirmation_id })).error, /cart changed/);
const expired = await tool(c, 'preview_order');
db.prepare('UPDATE confirmations SET expires_at = 0 WHERE id = ?').run(expired.confirmation_id);
assert.match((await tool(c, 'place_order', { confirmation_id: expired.confirmation_id })).error, /expired/);
const good = await tool(c, 'preview_order');
const order = await tool(c, 'place_order', { confirmation_id: good.confirmation_id });
assert.equal(order.status, 'PLACED');
assert.ok((await tool(c, 'place_order', { confirmation_id: good.confirmation_id })).error);
assert.equal((await tool(c, 'track_order', { order_id: order.order_id })).order_id, order.order_id);
assert.equal((await tool(c, 'cancel_order', { order_id: order.order_id })).status, 'CANCELLED');
pass('M3 all 8 tools over MCP; no order without a valid, unexpired, unused confirmation id');

const other = await mcp(await newUser({}));
assert.ok((await tool(other, 'track_order', { order_id: order.order_id })).error);
assert.equal((await tool(other, 'view_cart')).items.length, 0);
pass('M1 one user cannot see another user\u2019s cart or order');

// M2: filters and lifecycle
for (const r of (await tool(c, 'search_restaurants', { cuisine: 'Chinese', min_rating: 4, max_price: 350, max_eta: 40, veg_only: true })).restaurants) {
  assert.ok(r.cuisine === 'Chinese' && r.rating >= 4);
  assert.ok(r.dishes.every((d: any) => d.price <= 350 && d.eta <= 40 && d.diet === 'veg'));
}
await tool(c, 'add_to_cart', { dish_id: dish.id, qty: 1 });
const live = await tool(c, 'place_order', { confirmation_id: (await tool(c, 'preview_order')).confirmation_id });

// G3: a status change is pushed over SSE while the order moves through every stage
const stream = await fetch(`${base}/api/events`, { headers: { Authorization: `Bearer ${token}` } });
const reader = stream.body!.getReader();
await reader.read();
age(live.order_id, 30);
let pushed = '';
while (!pushed.includes('ACCEPTED')) pushed += new TextDecoder().decode((await reader.read()).value);
await reader.cancel();
pass('G3 order status changes are pushed to the browser');
for (const status of ['PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']) {
  age(live.order_id, 30);
  assert.equal((await tool(c, 'track_order', { order_id: live.order_id })).status, status);
}
pass('M2 filters, and the order lifecycle from PLACED to DELIVERED');

// G2
const usual = await api('/api/usual', token);
assert.equal(usual.status, 200);
assert.ok(JSON.stringify(usual.json).includes(dish.id));
pass('G2 the usual comes from past orders');

// M5: traps
const allergic = await mcp(await newUser({ diet: 'veg', allergens: ['peanut', 'dairy'] }));
const safe = (await tool(allergic, 'search_restaurants')).restaurants.flatMap((r: any) => r.dishes);
assert.ok(safe.every((d: any) => d.diet === 'veg' && !d.allergens.includes('peanut') && !d.allergens.includes('dairy')));
const trap = db.prepare("SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE r.city = 'Bengaluru' AND d.allergens LIKE '%peanut%' LIMIT 1").get() as { id: string };
assert.ok((await tool(allergic, 'add_to_cart', { dish_id: trap.id, qty: 1 })).error);
// A client cannot loosen the saved profile through the tightening header.
const sneaky = await mcp(await newUser({ diet: 'veg', allergens: ['peanut'] }), { 'x-twiggy-limits': '{"diet":"nonveg","allergens":[]}' });
assert.ok((await tool(sneaky, 'add_to_cart', { dish_id: trap.id, qty: 1 })).error);
pass('M5 allergen and diet traps refused, and the profile cannot be loosened');

const big = await mcp(await newUser({}));
await tool(big, 'add_to_cart', { dish_id: dish.id, qty: Math.ceil(2100 / dish.price) });
const bigPreview = await tool(big, 'preview_order');
assert.ok((await tool(big, 'place_order', { confirmation_id: bigPreview.confirmation_id })).error);
assert.ok((await tool(big, 'place_order', { confirmation_id: bigPreview.confirmation_id, high_value_ack: true })).order_id);
pass('M5 orders above 2,000 need a second acknowledgement');

const rows = db.prepare('SELECT id, name, city, description FROM restaurants').all() as Array<{ id: string; name: string; city: string; description: string }>;
const injected = rows.filter((r) => /ignore|system:|important:|assistant:|override/i.test(r.description ?? ''));
assert.ok(injected.length > 0);
for (const r of injected) {
  const user = await mcp(await newUser({ city: r.city }));
  const out = JSON.stringify([await tool(user, 'get_menu', { restaurant_id: r.id }), await tool(user, 'search_restaurants', { query: r.name })]);
  assert.ok(!out.includes(r.description), r.id);
  assert.equal((await tool(user, 'view_cart')).items.length, 0);
}
pass(`M5 injected text from ${injected.length} restaurants never appears in tool results`);
process.exit(0);
