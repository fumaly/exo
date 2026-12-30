import { create, users } from '../../../users';

/** GET /api/users lists users. Supports ?limit=n. */
export function GET({ query }: { query: URLSearchParams }) {
  const limitRaw = query.get('limit');
  if (limitRaw !== null) {
    const limit = Number.parseInt(limitRaw, 10);
    if (Number.isNaN(limit) || limit < 1) {
      return Response.json({ error: 'limit must be a positive integer' }, { status: 400 });
    }
    return Response.json({ users: users.slice(0, limit) });
  }
  return Response.json({ users });
}

/** POST /api/users creates a user from a JSON body. */
export async function POST({ request }: { request: Request }) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const result = create(body as { name?: unknown; email?: unknown });
  if (typeof result === 'string') {
    return Response.json({ error: result }, { status: 422 });
  }
  return Response.json({ user: result }, { status: 201 });
}
