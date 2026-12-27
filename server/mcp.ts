/**
 * Official MCP Server (Streamable HTTP) mounted at /mcp.
 * Exposes all 8 required Twiggy tools with typed Zod schemas and strict per-user Bearer auth.
 */
import type { Request, Response } from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import {
  Refused,
  cancelOrder,
  getMenu,
  lookupUserByToken,
  normalizeAllergens,
  placeOrder,
  previewOrder,
  searchRestaurants,
  setCartItem,
  trackOrder,
  viewCart,
  type UserRow,
} from './core.js';
import { getDb } from './db.js';

function jsonResult(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data) }],
    structuredContent: data as Record<string, unknown>,
  };
}

function errorResult(err: unknown) {
  const message =
    err instanceof Refused
      ? err.message
      : err instanceof Error
        ? err.message
        : 'tool execution failed';
  return {
    isError: true,
    content: [{ type: 'text' as const, text: message }],
  };
}

const DIETS = ['nonveg', 'eggetarian', 'veg', 'jain'];

// A client may ask for stricter rules than the saved profile, never looser ones.
export function tighten(user: UserRow, header: unknown): UserRow {
  if (typeof header !== 'string') return user;
  try {
    const extra = JSON.parse(header) as { diet?: string; allergens?: string[] };
    const diet = DIETS.indexOf(String(extra.diet)) > DIETS.indexOf(user.diet) ? String(extra.diet) : user.diet;
    const allergens = normalizeAllergens([...JSON.parse(user.allergens || '[]'), ...(extra.allergens ?? [])]);
    return { ...user, diet, allergens: JSON.stringify(allergens) };
  } catch {
    return user;
  }
}

const Dish = z.looseObject({ id: z.string(), name: z.string(), price: z.number(), spice: z.number(), allergens: z.array(z.string()), eta: z.number().optional() });
const Restaurant = z.looseObject({ id: z.string(), name: z.string(), cuisine: z.string(), rating: z.number(), dishes: z.array(Dish) });
const Line = z.looseObject({ dish_id: z.string(), name: z.string(), qty: z.number(), price: z.number() });
const Cart = { items: z.array(Line), item_total: z.number(), delivery_fee: z.number(), total: z.number() };
const Order = z.looseObject({ order_id: z.number(), status: z.string(), total: z.number(), eta_seconds: z.number(), items: z.array(Line) });

function buildMcpServerForUser(user: UserRow): McpServer {
  const db = getDb();
  const server = new McpServer({
    name: 'twiggy',
    version: '1.0.0',
  });

  server.registerTool(
    'search_restaurants',
    {
      outputSchema: z.looseObject({ restaurants: z.array(Restaurant) }),
      title: 'Search Restaurants',
      description:
        "Search restaurants in the user's city. Returns only dishes safe for this user's diet and allergens. query matches a dish or restaurant name; max_price is per dish in rupees; max_eta is minutes; spice is 0-5.",
      inputSchema: {
        query: z.string().optional(),
        cuisine: z.string().optional(),
        veg_only: z.boolean().optional(),
        max_price: z.number().optional(),
        min_rating: z.number().optional(),
        max_eta: z.number().optional(),
        min_spice: z.number().optional(),
        max_spice: z.number().optional(),
      },
    },
    async (args) => {
      try {
        const restaurants = searchRestaurants(db, user, {
          query: args.query ?? null,
          cuisine: args.cuisine ?? null,
          veg_only: Boolean(args.veg_only),
          max_price: args.max_price ?? null,
          min_rating: args.min_rating ?? 0,
          max_eta: args.max_eta ?? null,
          min_spice: args.min_spice ?? 0,
          max_spice: args.max_spice ?? 5,
        });
        return jsonResult({ restaurants });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'get_menu',
    {
      outputSchema: z.looseObject({ dishes: z.array(Dish) }),
      title: 'Get Restaurant Menu',
      description: 'List the dishes at one restaurant that are safe for this user.',
      inputSchema: {
        restaurant_id: z.string(),
      },
    },
    async (args) => {
      try {
        const dishes = getMenu(db, user, args.restaurant_id);
        return jsonResult({ dishes });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'add_to_cart',
    {
      outputSchema: z.looseObject(Cart),
      title: 'Add or Update Cart Item',
      description:
        'Set the quantity of a dish in the cart (not an increment). qty 0 removes it. One restaurant per cart. Blocks closed restaurants and unsafe dishes.',
      inputSchema: {
        dish_id: z.string(),
        qty: z.number().int().min(0).max(50),
      },
    },
    async (args) => {
      try {
        const cart = setCartItem(db, user, args.dish_id, args.qty);
        return jsonResult(cart);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'view_cart',
    {
      outputSchema: z.looseObject(Cart),
      title: 'View Cart',
      description: 'Show the current user cart and totals including delivery fee.',
      inputSchema: {},
    },
    async () => {
      try {
        const cart = viewCart(db, user);
        return jsonResult(cart);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'preview_order',
    {
      outputSchema: z.looseObject({ ...Cart, confirmation_id: z.string(), expires_at: z.number(), eta: z.number(), needs_high_value_ack: z.boolean() }),
      title: 'Preview Order',
      description:
        'Price the cart and return a single-use confirmation_id (valid 5 minutes). Always show this preview to the user before calling place_order.',
      inputSchema: {},
    },
    async () => {
      try {
        const preview = previewOrder(db, user);
        return jsonResult(preview);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'place_order',
    {
      outputSchema: Order,
      title: 'Place Order',
      description:
        'Place the order using a valid, unexpired, unused confirmation_id from preview_order. Set high_value_ack=true only after explicit second confirmation for orders above ₹2,000.',
      inputSchema: {
        confirmation_id: z.string(),
        high_value_ack: z.boolean().optional(),
      },
    },
    async (args) => {
      try {
        const order = placeOrder(db, user, args.confirmation_id, {
          high_value_ack: Boolean(args.high_value_ack),
        });
        return jsonResult(order);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'track_order',
    {
      outputSchema: Order,
      title: 'Track Order',
      description: 'Return current simulated status and seconds left until delivery.',
      inputSchema: {
        order_id: z.number().int(),
      },
    },
    async (args) => {
      try {
        const order = trackOrder(db, user, args.order_id);
        return jsonResult(order);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'cancel_order',
    {
      outputSchema: Order,
      title: 'Cancel Order',
      description: 'Cancel an order (allowed only while PLACED or ACCEPTED).',
      inputSchema: {
        order_id: z.number().int(),
      },
    },
    async (args) => {
      try {
        const order = cancelOrder(db, user, args.order_id);
        return jsonResult(order);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  return server;
}

/**
 * Stateless Streamable HTTP handler for /mcp.
 * Authenticates every request via Authorization: Bearer <token>.
 */
export async function handleMcpRequest(req: Request, res: Response): Promise<void> {
  const authHeader = String(req.headers.authorization ?? '');
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'not authenticated' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const db = getDb();
  const user = lookupUserByToken(db, token);
  if (!user) {
    res.status(401).json({ error: 'not authenticated' });
    return;
  }

  try {
    const server = buildMcpServerForUser(tighten(user, req.headers['x-twiggy-limits']));
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('[mcp] error handling request:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'internal mcp error' });
    }
  }
}
