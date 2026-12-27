# Architecture

```mermaid
flowchart TD
    WEB[React web app] -->|HTTP and SSE| API[Express: REST API and chat]
    EXT[MCP Inspector and other MCP clients] -->|Streamable HTTP + bearer token| MCP
    API --> GENIE[Genie agent: limits, clarification, confirmation]
    GENIE <--> LLM[Groq, NVIDIA, OpenRouter, Gemini, then rule-based planner]
    GENIE --> CLIENT[MCP client]
    CLIENT -->|Streamable HTTP + 5-minute token| MCP[MCP server: 8 typed tools]
    MCP --> CORE[Commerce core: diet, allergens, carts, ETA, orders]
    API -->|menus, cart, orders| CORE
    CORE --> DB[(SQLite)]
```

## Components
| File | Responsibility |
|---|---|
| server/core.ts | all commerce rules: search, ETA, carts, confirmation, orders, lifecycle |
| server/mcp.ts | 8 tools with typed input and output schemas, one user per token |
| server/agent.ts | conversation state, user limits, confirmation, fixed replies |
| server/mcpClient.ts | Genie's connection to /mcp |
| server/llm.ts | provider fallback, streaming, rule-based planner |
| server.ts | REST API, auth, chat and order event streams |

I gave Genie no private route for tool actions. It gets a 5-minute token for each chat turn, which is deleted afterwards. Some read-only context (cart, latest order) is read from core directly.

## Data model
users, tokens, restaurants, dishes, carts, cart_items, guest_dishes, addresses, confirmations, orders, order_notes, reservations, chat_sessions. Carts and orders belong to one user. Passwords use scrypt; tokens are stored hashed.

## Orders
ETA = preparation minutes + 3 minutes per km. Delivery costs ₹30. Status moves PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY, DELIVERED every 30 seconds. Closed restaurants cannot take orders.

## Why the confirmation id lives in code
A prompt can be ignored or overridden by injected text, so I never offer place_order to the model. preview_order stores a single-use id tied to the user and a hash of the cart, valid for 5 minutes. Genie calls place_order only after the user's own "yes". Over MCP, any client must supply a valid id. Before placing an order, the id must belong to the user, be unused and unexpired, and match the current cart. Orders above ₹2,000 also need a second acknowledgement.

## How Genie decides to ask or act
- I tell the model to ask one question when a request is vague.
- My code blocks cart changes for messages that only look ("show", "how much", a question).
- Code asks before removing items or replacing another restaurant's cart.
- Track, cancel, show cart, group order, greetings and wrong-city requests are answered by rules, without the model.

## Guardrails in code
- Allergen and diet checks on every cart change and preview. Chat statements can tighten the saved profile, never loosen it.
- Price, spice and delivery-time limits stated by the user are applied to tool arguments; price and delivery time are checked again at preview.
- Orders above ₹2,000 need a second acknowledgement.
- Restaurant descriptions are never returned by the tools, so injected text does not reach the model that way.
- A reply quoting an unknown price is replaced with real search results.

## Trade-offs I made
- Rules give predictable behaviour and save AI calls, but understand fewer phrasings than a model.
- I chose SQLite because it needs no setup. The cost is that production needs a persistent disk.
- Free AI tiers cause rate limits, so results vary by the model that answers.