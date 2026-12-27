/** Free-tier LLM fallback chain (Groq -> OpenRouter -> Gemini) plus a no-key planner. */
import type { DatabaseSync } from 'node:sqlite';
import { viewCart, type UserRow } from './core.js';
import { isBrowsing, recommendPicks } from './recommend.js';

type Block = Record<string, any>;
export const usage = { tokens: 0, answered: {} as Record<string, number> };

export interface LlmHooks {
  onText: (text: string) => void;
  onReset: () => void;
  remove: (dishId: string) => Promise<void>;
}

// Reads a streamed reply, passing words on as they arrive. A plain JSON reply is accepted too.
async function readReply(res: Response, onText: (t: string) => void, alive: () => void) {
  if (!res.headers.get('content-type')?.includes('text/event-stream')) {
    const data: any = await res.json();
    return { message: data.choices[0].message, tokens: data.usage?.total_tokens ?? 0, model: data.model };
  }
  const message: any = { content: '', tool_calls: [] as any[] };
  let tokens = 0;
  let model: string | undefined;
  let buffer = '';
  const decoder = new TextDecoder();
  for await (const chunk of res.body as any) {
    alive();
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop()!;
    for (const line of lines) {
      if (!line.startsWith('data:') || line.includes('[DONE]')) continue;
      const data = JSON.parse(line.slice(5));
      if (data.error) throw new Error(data.error.message ?? 'stream error');
      model ??= data.model;
      tokens = data.usage?.total_tokens ?? data.x_groq?.usage?.total_tokens ?? tokens;
      const delta = data.choices?.[0]?.delta;
      if (delta?.content) {
        message.content += delta.content;
        onText(delta.content);
      }
      for (const c of delta?.tool_calls ?? []) {
        const i = c.index ?? message.tool_calls.length;
        const call = (message.tool_calls[i] ??= { id: '', function: { name: '', arguments: '' } });
        if (c.id) call.id = c.id;
        if (c.function?.name) call.function.name = c.function.name;
        call.function.arguments += c.function?.arguments ?? '';
        if (c.extra_content) call.extra_content = c.extra_content;
      }
    }
  }
  message.tool_calls = message.tool_calls.filter(Boolean);
  return { message, tokens, model };
}

const PROVIDERS = [
   ['OLLAMA_API_KEY', 'http://localhost:11434/v1', 'OLLAMA_MODEL', 'qwen3:8b'],
  ['GROQ_API_KEY', 'https://api.groq.com/openai/v1', 'GROQ_MODEL', 'openai/gpt-oss-120b'],
  [
  'NVIDIA_API_KEY',
  'https://integrate.api.nvidia.com/v1',
  'NVIDIA_MODEL',
  'nvidia/nemotron-3.5-super-vl-120b-a12b'
],['OPENROUTER_API_KEY', 'https://openrouter.ai/api/v1', 'OPENROUTER_MODEL', 'openrouter/free'],
  ['GEMINI_API_KEY', 'https://generativelanguage.googleapis.com/v1beta/openai', 'LLM_MODEL', 'gemini-flash-latest'],
];

// Gemini 3 rejects replayed tool calls without a thought signature; other providers reject the extra field.
function toMessages(system: string, input: Block[], gemini: boolean) {
  const out: Block[] = [{ role: 'system', content: system }];
  for (const b of input) {
    if (b.type === 'user_input' || b.type === 'model_output')
      out.push({ role: b.type === 'user_input' ? 'user' : 'assistant', content: b.content[0].text });
    else if (b.type === 'function_call') {
      const call: Block = { id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.arguments) } };
      // Calls made by another provider have no signature, so Google's documented skip value is sent.
      if (gemini) call.extra_content = b.extra_content ?? { google: { thought_signature: 'skip_thought_signature_validator' } };
      const last = out[out.length - 1];
      if (last.tool_calls) last.tool_calls.push(call);
      else out.push({ role: 'assistant', content: null, tool_calls: [call] });
    } else if (b.type === 'function_result')
      out.push({ role: 'tool', tool_call_id: b.call_id, content: b.result });
  }
  return out;
}

async function offline(db: DatabaseSync, user: UserRow, input: Block[], limit: number | null, past: string[], remove: LlmHooks['remove']) {
  const say = (t: string) => ({ steps: [] as Block[], output_text: t });
  const call = (dish_id: string, qty: number) => ({
    steps: [{ type: 'function_call', id: `off_${Date.now()}`, name: 'add_to_cart', arguments: { dish_id, qty } }] as Block[],
    output_text: '',
  });
  const results = input.filter((b) => b.type === 'function_result');
  const last = results[results.length - 1];
  // Only a finished add_to_cart may be reported as added. After a search, plan from the user's own words.
  const userText = String([...input].reverse().find((b) => b.type === 'user_input')!.content[0].text);
  // A blocked add while the user is only looking is not an error to show: fall through and list options.
  if (last?.name === 'add_to_cart' && !isBrowsing(userText)) {
    const r = JSON.parse(last.result);
    if (/ask the user before removing/.test(r.error ?? '')) return say('Should I remove the items already in your cart?');
    if (r.error && /another restaurant/.test(r.error)) return say('Your cart has items from another restaurant. Say "replace those items" to clear it and add this.');
    return say(r.error ? 'I couldn\u2019t add that just now. Which dish would you like?' : 'Added to your cart.');
  }
  const norm = (t: string) => t.toLowerCase().replace(/bir[iy]+[ya]*ni/g, 'biryani');
  const lastUser = [...input].reverse().find((b) => b.type === 'user_input')!;
  let text = norm(String(lastUser.content[0].text));
  const qty = Number(/\b([1-9]|[1-4]\d)\b(?= (?!min|rs|rupee|km|hour)[a-z])/.exec(text)?.[1]) || (/\b(two|do)\b/.test(text) ? 2 : /\b(three|teen)\b/.test(text) ? 3 : 1);
  const maxEta = Number(/(\d+)\s*min/.exec(text)?.[1]) || Infinity;
  const spicy = /spicy|teekha|tikha/.test(text);
  let items = viewCart(db, user).items;
  if (/replace|clear (the )?cart|remove (those|these|all)/.test(text)) {
    for (const i of items) await remove(i.dish_id);
    items = [];
    const before = [...past].reverse().find((t) => !/^(no|yes)\b|replace|remove|clear/i.test(t));
    if (!before) return say('I cleared your cart. What should I add?');
    text = norm(before);
  }
  if (/make it|quantity/.test(text)) return items.length ? call(items[0].dish_id, qty) : say('Your cart is empty. Which dish should I add?');
  if (/^\W*(something( nice| good)?|food|i'?m hungry|order (food|something))\W*$/.test(text))
    return say('What are you in the mood for: a cuisine or dish, and a budget?');
  const picks: any[] = recommendPicks(db, user, text, limit, 500);
  const foodWords = /\b(order|add|get|want|need|give|send|bring|buy|mangao|mangwa|chahiye|karo|lunch|dinner|breakfast|snack|hungry|food|eat|meal|spicy|teekha|veg|jain|sweet|something|options?|show|find|suggest|recommend|menu|dikhao|batao|under|below|make it|replace)\b/;
  const all = picks.flatMap((r) => r.dishes).filter((d: any) => (d.eta ?? d.eta_min) <= maxEta && (!spicy || (d.spice ?? d.spice_level) >= 3));
  const vocab = new Set((db.prepare('SELECT DISTINCT name FROM dishes').all() as Array<{ name: string }>).flatMap((r) => r.name.toLowerCase().match(/[a-z]+/g) ?? []));
  for (const w of ['rasmalai', 'pizza', 'burger', 'pasta', 'momos', 'sushi']) vocab.add(w);
  for (const w of ['special', 'regular', 'large', 'small', 'style', 'spicy', 'with', 'and']) vocab.delete(w);
  const asked = (text.replace(/\b(?:no|without|allergic to)\s+\w+/g, '').match(/[a-z]+/g) ?? []).filter((w) => vocab.has(w));
  const score = (d: any) => asked.filter((w) => d.name.toLowerCase().includes(w)).length;
  const best = Math.max(0, ...all.map(score));
  // Anything that is not about food gets help text, never a dish in the cart.
  if (!asked.length && !foodWords.test(text)) return say('I can help you order food. Tell me a dish, a cuisine or a budget.');
  if (asked.length && !best) return say(`I couldn't find ${asked.join(' ')} that is safe for you and within your limits near you. Try another dish or budget.`);
  const dish = all.find((d: any) => score(d) === best);
  if (!dish) return say('Nothing safe for your profile matches that. Try another dish or budget.');
  if (isBrowsing(String(lastUser.content[0].text))) {
    const top = all.filter((d: any) => score(d) === best).slice(0, 3);
    return say(`Some options: ${top.map((d: any) => `${d.name} (₹${d.price}, about ${d.eta ?? d.eta_min} min)`).join('; ')}. Which one should I add?`);
  }
  return call(dish.id, qty);
}

export function llmClient(
  db: DatabaseSync,
  user: UserRow,
  limit: number | null,
  past: string[] = [],
  hooks: LlmHooks = { onText: () => {}, onReset: () => {}, remove: async () => {} }
) {
  return {
    interactions: {
      async create(req: any): Promise<{ steps: Block[]; output_text: string }> {
        const tools = req.tools.map(({ type, ...fn }: Block) => ({ type, function: fn }));
        for (const [keyVar, base, modelVar, model] of process.env.LLM_OFFLINE ? [] : PROVIDERS) {
          const key = process.env[keyVar];
          if (!key) continue;
          let spoke = false;
          // Gives up after a silence, not after a fixed total, so a long streamed reply is not cut off.
          const stop = new AbortController();
          let timer: ReturnType<typeof setTimeout> | undefined;
          const alive = () => {
            clearTimeout(timer);
            timer = setTimeout(() => stop.abort(new Error('timed out')), Number(process.env.LLM_TIMEOUT_MS) || 9000);
          };
          try {
            alive();
            const res = await fetch(`${base}/chat/completions`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                model: process.env[modelVar] || model,
                messages: toMessages(req.system_instruction, req.input, keyVar === 'GEMINI_API_KEY'),
                tools,
                stream: true,
                stream_options: { include_usage: true },
                // Low reasoning keeps replies quick; OpenRouter's free router picks its own.
                ...(keyVar === 'OPENROUTER_API_KEY' ? {} : { reasoning_effort: 'low' }),
              }),
              signal: stop.signal,
            });
            if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 600)}`);
            const reply = await readReply(res, (t) => {
              spoke = true;
              hooks.onText(t);
            }, alive);
            usage.tokens += reply.tokens;
            const msg = reply.message;
            const steps = (msg.tool_calls ?? []).map((c: any) => ({
              type: 'function_call', id: c.id, name: c.function.name, arguments: JSON.parse(c.function.arguments || '{}') || {},
              extra_content: c.extra_content,
            }));
            if (!steps.length && !msg.content?.trim()) throw new Error('empty reply');
            console.log(`[llm] answered by ${keyVar.replace('_API_KEY', '')} (${reply.model ?? process.env[modelVar] ?? model})`);
            const who = keyVar.replace('_API_KEY', '');
            usage.answered[who] = (usage.answered[who] ?? 0) + 1;
            return { steps, output_text: msg.content ?? '' };
          } catch (err) {
            console.warn(`[llm] ${keyVar} failed, trying next:`, (err as Error).message);
            if (spoke) hooks.onReset();
          } finally {
            clearTimeout(timer);
          }
        }
        console.warn('[llm] answered by the built-in planner (no AI provider succeeded)');
        usage.answered.planner = (usage.answered.planner ?? 0) + 1;
        return offline(db, user, req.input, limit, past, hooks.remove);
      },
    },
  };
}