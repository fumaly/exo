export interface Post {
  slug: string;
  title: string;
  body: string;
}

export const posts: Post[] = [
  { slug: 'hello', title: 'Hello exo', body: 'A framework that owns its runtime.' },
  { slug: 'actions', title: 'Server actions', body: 'Server code stays on the server.' },
];

export function findPost(slug: string): Post | undefined {
  return posts.find((post) => post.slug === slug);
}
