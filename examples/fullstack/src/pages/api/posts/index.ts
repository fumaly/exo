import { posts } from '../../../posts';

/** GET /api/posts — list posts, optionally filtered with ?slug= */
export function GET({ query }: { query: URLSearchParams }) {
  const slug = query.get('slug');
  if (slug !== null) {
    const post = posts.find((p) => p.slug === slug);
    if (post === undefined) {
      return Response.json({ error: `No post with slug "${slug}"` }, { status: 404 });
    }
    return Response.json({ post });
  }
  return Response.json({ posts });
}
