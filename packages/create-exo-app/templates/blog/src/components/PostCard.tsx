import { component } from '@fumaly/exo';
import { Link } from '@fumaly/exo/router';
import { formatDate, type Post } from '../lib/posts';

export const PostCard = component(function PostCard(props: { post: Post }) {
  const { post } = props;
  return (
    <article class="post-card">
      <p class="post-meta">
        <span class="tag">{post.tag}</span>
        <time dateTime={post.published}>{formatDate(post.published)}</time>
        <span aria-hidden="true">·</span>
        <span>{post.readingMinutes} min read</span>
      </p>
      <h2>
        <Link href={`/blog/${post.slug}`}>{post.title}</Link>
      </h2>
      <p class="post-excerpt">{post.excerpt}</p>
      <Link class="read-more" href={`/blog/${post.slug}`}>
        Read article <span aria-hidden="true">→</span>
      </Link>
    </article>
  );
});
