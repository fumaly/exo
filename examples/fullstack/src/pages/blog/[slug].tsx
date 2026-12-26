import { state } from '@fumaly/exo';
import { findPost } from '../../posts';

export default function BlogPost({ params }: { params: Record<string, string> }) {
  const post = findPost(params.slug ?? '');
  const likes = state(0);

  if (post === undefined) {
    return (
      <section>
        <h2>Post not found</h2>
        <p>
          No post matches <code>{params.slug}</code>. <a href="/blog">Back to the blog</a>.
        </p>
      </section>
    );
  }

  return (
    <article>
      <h2>{post.title}</h2>
      <p class="excerpt">{post.excerpt}</p>
      <p>{post.body}</p>
      <button type="button" onClick={() => likes.value++}>
        ♥ {likes.value}
      </button>
    </article>
  );
}
