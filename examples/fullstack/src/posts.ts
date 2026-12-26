export interface Post {
  slug: string;
  title: string;
  excerpt: string;
  body: string;
}

export const posts: Post[] = [
  {
    slug: 'hello-exo',
    title: 'Hello, @fumaly/exo',
    excerpt: 'Why this framework exists.',
    body: '@fumaly/exo is a standalone full-stack framework: its own JSX runtime, reactivity, renderer, router and build system.',
  },
  {
    slug: 'reactivity',
    title: 'Reactivity in @fumaly/exo',
    excerpt: 'state, effect, memo and computed.',
    body: 'Components read reactive values during render; when those values change, the component re-renders and the DOM is patched.',
  },
  {
    slug: 'shipping-v0-1',
    title: 'Shipping v0.1.0',
    excerpt: 'What works and what does not.',
    body: 'v0.1.0 supports SSR, hydration, file-based routing and API routes. Streaming SSR and server components are future work.',
  },
];

export function findPost(slug: string): Post | undefined {
  return posts.find((post) => post.slug === slug);
}
