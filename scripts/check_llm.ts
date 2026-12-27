/** Checks each configured AI key with a tool call and the reply after it. Run: npm run check:llm */
import 'dotenv/config';
import { llmClient } from '../server/llm.js';

const KEYS = ['GROQ_API_KEY', 'OPENROUTER_API_KEY', 'GEMINI_API_KEY'];
const all = Object.fromEntries(KEYS.map((k) => [k, process.env[k] ?? '']));
const tools = [{ type: 'function', name: 'get_time', description: 'Get the current time', parameters: { type: 'object', properties: {} } }];
const user = { type: 'user_input', content: [{ type: 'text', text: 'Use the get_time tool, then tell me the time.' }] };

for (const key of KEYS) {
  if (!all[key]) { console.log(`SKIP ${key}: not set`); continue; }
  for (const k of KEYS) process.env[k] = k === key ? all[k] : '';
  let failure = '';
  const warn = console.warn;
  console.warn = (...a: unknown[]) => { failure ||= a.join(' '); };
  // The built-in planner needs a database, so reaching it throws and counts as a failure.
  const ai = llmClient(null as never, null as never, null);
  const req = { system_instruction: 'Be brief.', tools, input: [user] as object[] };
  try {
    const first = await ai.interactions.create(req);
    const call = first.steps[0];
    if (!call) throw new Error('no tool call returned');
    req.input = [user, call, { type: 'function_result', call_id: call.id, name: call.name, result: '{"time":"12:00"}' }];
    const second = await ai.interactions.create(req);
    console.log(`OK   ${key}: ${second.output_text.slice(0, 80)}`);
  } catch (err) {
    console.log(`FAIL ${key}: ${failure || (err as Error).message}`);
  }
  console.warn = warn;
}
