import { findPost } from '../../../posts';

/** GET /api/posts/:slug returns a single post as JSON. */
export function GET({ params }: { params: Record<string, string> }) {
  const post = findPost(params.slug ?? '');
  if (post === undefined) {
    return Response.json({ error: `No post with slug "${params.slug}"` }, { status: 404 });
  }
  return Response.json({ post });
}
