import {
  type ApiContext,
  commitSession,
  HttpError,
  loadSession,
  tryGetRequestContext,
} from '@fumaly/exo/server';
import { sessionOptions } from '../../lib/session';

interface User {
  id: number;
  name: string;
}

const users: User[] = [
  { id: 1, name: 'ada' },
  { id: 2, name: 'grace' },
];

export async function GET() {
  const requestContext = tryGetRequestContext();
  if (requestContext === null) {
    throw new HttpError(500, 'Request context is missing.');
  }
  return Response.json({ users });
}

export async function POST({ request, context }: ApiContext) {
  const body = (await request.json()) as { name?: unknown };
  if (typeof body.name !== 'string' || body.name.trim().length < 2) {
    return Response.json({ error: 'name must be at least 2 characters' }, { status: 422 });
  }
  const user = { id: users.length + 1, name: body.name.trim() };
  users.push(user);

  const session = loadSession(context.cookies, sessionOptions());
  const created = session.get<number>('created') ?? 0;
  session.set('created', created + 1);
  commitSession(session, context.cookies, sessionOptions());

  return Response.json({ user, created: created + 1 }, { status: 201 });
}
