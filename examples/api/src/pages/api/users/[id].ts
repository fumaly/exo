import { remove, update, users } from '../../../users';

function findUser(id: string): { id: number } | string {
  const parsed = Number.parseInt(id, 10);
  if (Number.isNaN(parsed)) {
    return `"${id}" is not a numeric user id.`;
  }
  return { id: parsed };
}

/** GET /api/users/:id */
export function GET({ params }: { params: Record<string, string> }) {
  const parsed = findUser(params.id ?? '');
  if (typeof parsed === 'string') {
    return Response.json({ error: parsed }, { status: 400 });
  }
  const user = users.find((u) => u.id === parsed.id);
  if (user === undefined) {
    return Response.json({ error: `No user with id ${parsed.id}` }, { status: 404 });
  }
  return Response.json({ user });
}

/** PUT /api/users/:id */
export async function PUT({
  params,
  request,
}: {
  params: Record<string, string>;
  request: Request;
}) {
  const parsed = findUser(params.id ?? '');
  if (typeof parsed === 'string') {
    return Response.json({ error: parsed }, { status: 400 });
  }
  let body: { name?: unknown; email?: unknown };
  try {
    body = (await request.json()) as { name?: unknown; email?: unknown };
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const result = update(parsed.id, body);
  if (result === undefined) {
    return Response.json({ error: `No user with id ${parsed.id}` }, { status: 404 });
  }
  if (typeof result === 'string') {
    return Response.json({ error: result }, { status: 422 });
  }
  return Response.json({ user: result });
}

/** DELETE /api/users/:id */
export function DELETE({ params }: { params: Record<string, string> }) {
  const parsed = findUser(params.id ?? '');
  if (typeof parsed === 'string') {
    return Response.json({ error: parsed }, { status: 400 });
  }
  if (!remove(parsed.id)) {
    return Response.json({ error: `No user with id ${parsed.id}` }, { status: 404 });
  }
  return new Response(null, { status: 204 });
}
