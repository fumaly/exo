import { posts } from '../posts';

export const metadata = {
  title: 'Home — full-stack example',
  description: 'SSR pages, dynamic routes, API endpoints and client interactivity.',
};

export default function Home() {
  return (
    <section>
      <h2>A tiny full-stack blog</h2>
      <ul>
        {posts.map((post) => (
          <li key={post.slug}>
            <a href={`/blog/${post.slug}`}>{post.title}</a>
          </li>
        ))}
      </ul>
      <p>
        The blog data lives in a plain module, the pages are server-rendered with dynamic routes (
        <code>/blog/:slug</code>), and a JSON API serves the same data at{' '}
        <a href="/api/posts">/api/posts</a>.
      </p>
    </section>
  );
}
