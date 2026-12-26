import { posts } from '../../posts';

export const metadata = { title: 'Blog — full-stack example' };

export default function BlogIndex() {
  return (
    <section>
      <h2>All posts</h2>
      <ul>
        {posts.map((post) => (
          <li key={post.slug}>
            <a href={`/blog/${post.slug}`}>{post.title}</a> — {post.excerpt}
          </li>
        ))}
      </ul>
    </section>
  );
}
