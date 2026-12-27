import { type ApiContext, commitSession, destroySession, loadSession } from '@fumaly/exo/server';
import { sessionOptions } from '../../lib/session';

export async function GET({ context }: ApiContext) {
  const session = loadSession(context.cookies, sessionOptions());
  return Response.json({ user: session.get('user') ?? null, count: session.get('count') ?? 0 });
}

export async function POST({ request, context }: ApiContext) {
  const body = (await request.json()) as { user?: string };
  if (body.user === undefined) {
    destroySession(context.cookies, sessionOptions());
    return Response.json({ user: null });
  }
  const session = loadSession(context.cookies, sessionOptions());
  const count = (session.get<number>('count') ?? 0) + 1;
  session.set('user', body.user);
  session.set('count', count);
  commitSession(session, context.cookies, sessionOptions());
  return Response.json({ user: body.user, count });
}
