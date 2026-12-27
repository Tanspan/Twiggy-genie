# Twiggy Genie

I built food ordering across 6 cities (120 restaurants, 3,000 dishes). It has three pieces: a commerce API, an authenticated MCP server (Streamable HTTP), and Genie, my web agent that orders through the same MCP tools.

- **Live app:** [Twiggy Genie](https://twiggy-genie-aynf.onrender.com)
- **MCP endpoint:** [Twiggy MCP Server](https://twiggy-genie-aynf.onrender.com/mcp)
- **Design:** [ARCHITECTURE.md](ARCHITECTURE.md)

## Test token
    curl -X POST http://localhost:3000/api/eval/token -H "Content-Type: application/json" \
      -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'

This creates a fresh user with that profile and returns `{"token":"..."}`. Send it as `Authorization: Bearer <token>` to `/mcp`. It lasts one hour. `diet` is `veg`, `jain`, `eggetarian` or `nonveg`.

## MCP tools
| Tool | Purpose |
|---|---|
| search_restaurants | filter by cuisine, veg, price, rating, ETA, spice |
| get_menu | safe dishes of one restaurant |
| add_to_cart | set a quantity (0 removes) |
| view_cart | items and totals |
| preview_order | totals, ETA and a confirmation id |
| place_order | requires that confirmation id |
| track_order | current status |
| cancel_order | cancel before preparation |

To use MCP Inspector: `npx @modelcontextprotocol/inspector`, choose Streamable HTTP, enter the MCP URL and the token.

## Run locally
Needs Node 22.13 or later.

    npm install
    cp .env.example .env
    npm run dev            # http://localhost:3000

| Variable | Use |
|---|---|
| GROQ_API_KEY, GROQ_MODEL | first AI provider |
| NVIDIA_API_KEY | second |
| OPENROUTER_API_KEY, OPENROUTER_MODEL | backup |
| GEMINI_API_KEY, LLM_MODEL | backup |
| LLM_TIMEOUT_MS | silence allowed before trying the next (9000) |
| JWT_SECRET, APP_URL, DB_PATH, ENFORCE_HOURS | app settings |

A rule-based planner answers if no provider does.

## Deploy
Build: `npm install --include=dev && npm run build`. Start: `npm start`. Set `NODE_ENV=production`, `NODE_VERSION=24`, `JWT_SECRET`, `APP_URL` and an AI key. SQLite is a local file, so without a persistent disk, accounts and orders reset on restart.

## Evals
`npm run eval` runs all 40 sample intents end to end. Add `--delay=15000` for free-tier rate limits, or `--offline` for the rule-based planner.

| Measure | Real AI | Offline planner (not an AI) |
|---|---|---|
| Task success | **29/40 (72.5%)** | 40/40 (100%) |
| Constraint violations | 0 | 0 |
| Average tool calls | 2.23 | 1.60 |
| Average latency | 11,190 ms | 187 ms |
| Cost | $0 on free tiers (347,119 tokens) | $0 |

**Which model this measures:** Groq `openai/gpt-oss-120b` is my first provider and NVIDIA my second. Groq's daily limit ran out during this run, so 121 replies came from NVIDIA Nemotron 3.5 Super 120B and 2 from Groq. It is mainly a Nemotron score. Latency includes the failed Groq attempts.

**The 11 failures**
| Problem | Intents |
|---|---|
| A safe dish fitted, but no preview was made | 1, 7, 13, 20, 27, 35 |
| No confirmation asked | 2, 15, 22, 29 |
| No above-2,000 check (no preview was reached) | 5 |

All are order requests such as "chicken biryani for two" or "a dessert under 150". Nothing was ordered and no diet or allergen rule was broken. A likely cause, not yet verified, is that the model treats a request without the word "order" as browsing.

**A failure I fixed:** my quantity check read the "300" in "under 300" as 300 dishes, so intent 1 failed in the offline eval. The check now counts only a number that directly follows an order word.

My eval scores totals, ETA, confirmation, clarification and diet/allergens. 

## Tests
    npm test          # no AI calls

Covers sign-up and login, per-user isolation, all 8 MCP tools, confirmation id reuse, expiry and cart changes, filters, order lifecycle, live updates, allergen, diet, above-2,000 and injected-text traps, streaming, and wrong inputs.

## Requirements
| Brief | Where |
|---|---|
| M1 auth and profile | server.ts, server/core.ts |
| M2 commerce API | server/core.ts |
| M3 MCP server | server/mcp.ts |
| M4 Genie | server/agent.ts, server/mcpClient.ts |
| M5 guardrails | server/core.ts, server/agent.ts |
| M6 evals | scripts/eval.ts |
| G1 streaming and tool trace | server/llm.ts, chat drawer |
| G2 usual order | "My Usual" |
| G3 live tracking | /api/events |

## Bonus
- **Voice:** microphone and spoken replies, in a browser with speech support such as Chrome.
- **Hinglish:** ordering, budgets, yes/no and cart commands. Many fixed replies are still in English.
- **Group order:** type "group order" for a friend link. One order, delivered to and paid by the host. Friends see dishes that suit both them and the host.
- **Time and weather picks:** ask "what should I eat?" (weather from Open-Meteo).

## Known limits
- Allergen checks use the dataset's fields, not real kitchen ingredients.
- Over MCP, the saved budget is flagged as `over_budget`, not blocked.
- AI wording can be wrong; the order preview holds the true figures.

## Demo

https://drive.google.com/file/d/1qsrNe9j2D-5_Hh60w7yKyyoyQ9QVO-ZJ/view?usp=sharing

## Result

<img width="1099" height="408" alt="Screenshot 2026-12-27 204008" src="https://github.com/user-attachments/assets/635653bc-a025-4352-a0a6-03a6dd1a3d8b" />

<img width="1093" height="391" alt="Screenshot 2026-12-27 204029" src="https://github.com/user-attachments/assets/8f65af27-5235-4b80-97b1-c0cafe707a09" />







