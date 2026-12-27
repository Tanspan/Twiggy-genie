/** Genie's MCP client: every tool Genie uses goes through /mcp, the same way an outside assistant's does. */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { DatabaseSync } from 'node:sqlite';
import { hashToken, issueToken, type UserRow } from './core.js';

export interface ToolOutcome {
  ok: boolean;
  data?: any;
  error?: string;
}

export async function connectGenie(db: DatabaseSync, user: UserRow, url: string) {
  // A short-lived token for this one chat turn, deleted when the turn ends.
  const token = issueToken(db, user.id, 300);
  const forget = () => db.prepare('DELETE FROM tokens WHERE token_hash = ?').run(hashToken(token));
  const client = new Client({ name: 'genie', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
        // Diet and allergens stated in chat. The server only ever uses them to tighten the saved profile.
        'x-twiggy-limits': JSON.stringify({ diet: user.diet, allergens: JSON.parse(user.allergens || '[]') }),
      },
    },
  });
  try {
    await client.connect(transport);
  } catch (err) {
    forget();
    throw err;
  }
  return {
    async call(name: string, args: Record<string, unknown> = {}): Promise<ToolOutcome> {
      try {
        const res: any = await client.callTool({ name, arguments: args });
        if (res.isError) return { ok: false, error: String(res.content?.[0]?.text ?? 'tool failed') };
        return { ok: true, data: res.structuredContent };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'tool failed' };
      }
    },
    async close() {
      await client.close();
      forget();
    },
  };
}
