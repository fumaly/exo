import { component, useHead } from '@fumaly/exo';
import { Link, type LoaderContext, notFound, useLoaderData, useParams } from '@fumaly/exo/router';
import { findPost, formatDate, listPosts, type Post } from '../../lib/posts';

interface ArticleData {
  post: Post;
  next: { slug: string; title: string } | null;
}

/**
 * Loaders run on the server. Throwing `notFound()` renders the not-found
 * boundary with a 404 status instead of the route error boundary.
 */
export const loader = ({ params }: LoaderContext): ArticleData => {
  const post = findPost(params.slug ?? '');
  if (post === undefined) {
    notFound(`No article at /blog/${params.slug ?? ''}`);
  }
  const following = listPosts().find((entry) => entry.slug !== post.slug);
  return {
    post,
    next: following !== undefined ? { slug: following.slug, title: following.title } : null,
  };
};

export default component(function Article() {
  const data = useLoaderData<ArticleData>();
  const params = useParams<{ slug: string }>();
  const { post, next } = data;

  // Dynamic metadata: the module-level `metadata` export cannot depend on
  // loader data, so the article sets its own head values while rendering.
  useHead({
    title: `${post.title} — __EXO_APP_TITLE__`,
    description: post.excerpt,
    meta: [{ property: 'og:type', content: 'article' }],
  });

  return (
    <article class="article">
      <header class="article-header">
        <p class="post-meta">
          <span class="tag">{post.tag}</span>
          <time dateTime={post.published}>{formatDate(post.published)}</time>
          <span aria-hidden="true">·</span>
          <span>{post.readingMinutes} min read</span>
        </p>
        <h1>{post.title}</h1>
        <p class="article-excerpt">{post.excerpt}</p>
      </header>
      <div class="article-body">
        {post.body.map((paragraph) => (
          <p>{paragraph}</p>
        ))}
      </div>
      <footer class="article-footer">
        <p class="article-slug">
          Route parameter: <code>{params.slug}</code>
        </p>
        {next !== null ? (
          <Link class="read-more" href={`/blog/${next.slug}`}>
            Next: {next.title} <span aria-hidden="true">→</span>
          </Link>
        ) : null}
        <p>
          <Link href="/">All articles</Link>
        </p>
      </footer>
    </article>
  );
});
