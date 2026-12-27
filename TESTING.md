# Testing steps (Windows PowerShell)

## 0. Setup

1. Copy your api keys into `.env`.
2. `npm install`

## 1. Automated test client (no AI calls)
    npm test
    npm run eval -- --offline
Expect every line to say PASS, "All 13/13 checks PASSED", and a 40-intent summary.
These include the MCP test client, the allergen, diet, above-2000 and injected-text traps.

## 2. Check the AI keys (a couple of calls per key)
    npm run check:llm

## 3. MCP Inspector (no AI calls)
Window 1:
    npm run dev
Window 2, get a token (valid for 1 hour):
    $r = Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/eval/token -ContentType "application/json" -Body '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
    $r.token
    npx @modelcontextprotocol/inspector
In the Inspector page: Transport "Streamable HTTP", URL http://localhost:3000/mcp,
header Authorization = Bearer <token> (or paste the token in the Bearer Token field). Connect, then List Tools (expect 8).

| # | Tool | Input | Expect |
|---|------|-------|--------|
| 1 | search_restaurants | max_price 400 | dishes, none with peanut; copy one restaurant id and dish id |
| 2 | get_menu | that restaurant_id | dishes |
| 3 | add_to_cart | that dish_id, qty 1 | 1 item |
| 4 | view_cart | none | price + 30 delivery |
| 5 | place_order | confirmation_id "abc" | refused |
| 6 | preview_order | none | a confirmation_id |
| 7 | place_order | that confirmation_id | order_id, PLACED |
| 8 | track_order | order_id | a status |
| 9 | cancel_order | order_id (within 60 seconds of step 7) | CANCELLED |
| 10 | place_order | the same confirmation_id again | refused |

## 4. Traps to try yourself
- add_to_cart with a made-up dish_id: refused.
- Above 2000: add a large qty, preview_order, place_order without high_value_ack: refused.
- Closed restaurant: get_menu for R013, then add_to_cart one of its dishes: refused.
- Peanut: get a second token with "allergens":[] and "diet":"nonveg", find a dish whose allergens include peanut,
  then try to add it while connected with the peanut token: refused.
The evaluators' hidden tests are not available; these only imitate the traps the brief names.

## 5. Browser (a few AI calls)
With `npm run dev` running, open http://localhost:3000 and sign up.
1. `something nice`: Genie asks one question, cart stays empty.
2. `show spicy veg food under 800 within 45 minutes`: a list, cart stays empty. The reply appears gradually; tool names show.
3. `add 1 <dish from the list>`: preview.
4. `make it two`: preview updates.
5. `swap it for something less spicy`: a different dish or a question.
6. `yes`: order placed once. Wait about 2 minutes: status messages reach DELIVERED in the chat.
7. Click "My Usual": shows what you ordered.
8. Log out and in again: profile is still there.

## 6. Real AI results (uses the most quota; do it last)
    npm run eval -- --delay=15000 | Tee-Object eval-results.txt
Takes more than 10 minutes. Check "Replies answered by": "planner" means the AI did not answer that reply.

If an intent fails, its number and reason are printed; use one for the walkthrough.



## 7. Bonus features (in Chrome)
1. Voice: click the microphone, allow access, say "show veg food under 300". Turn on spoken replies and hear the answer.
2. Hinglish: "300 mein veg biryani dikhao", "add 1 <dish>", "haan". Then "cart khali karo".
3. Group: add a dish, type "group order", open the link in a private window, pick a diet, add a dish. In the first window type "show my cart", then "checkout".
4. Suggestions: "what should I eat?" and the Weather Picks button.
