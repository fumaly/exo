/** In-memory article store: replace with a CMS or database query in production. */

export interface Post {
  slug: string;
  title: string;
  excerpt: string;
  published: string;
  readingMinutes: number;
  tag: string;
  body: string[];
}

export const posts: Post[] = [
  {
    slug: 'rendering-model',
    title: 'What “server first” actually buys you',
    excerpt:
      'A tour of the request path in a server-rendered framework, and why the first paint arrives before your JavaScript does.',
    published: '2026-02-18',
    readingMinutes: 6,
    tag: 'Architecture',
    body: [
      'The first byte a visitor receives is HTML produced by the same component code that runs in the browser. That single decision removes a whole class of problems: no loading spinner for the initial paint, no layout shift while the client fetches data, and no second implementation of the page for bots.',
      'On the server, a route loader runs before the component tree. Whatever it returns is serialized into the document and handed to the same component during hydration, so the client does not refetch the data it already has.',
      'The interesting part is what happens on navigation. The client asks for a data payload for the next URL, updates the route snapshot and re-renders only the layouts and page that changed. The shell, the header and any stateful component outside the route tree stay alive.',
    ],
  },
  {
    slug: 'fine-grained-signals',
    title: 'Signals are not a state manager',
    excerpt:
      'Why fine-grained reactivity changes how you structure components, and where a global store still makes sense.',
    published: '2026-02-04',
    readingMinutes: 8,
    tag: 'Reactivity',
    body: [
      'A signal is a value with subscribers. When the value changes, only the expressions that read it are scheduled for update. That granularity is the whole point: it removes the need to describe which parts of the UI depend on which part of the state.',
      'In practice, the most useful mental model is “derive, do not synchronize.” Keep the smallest possible set of writable values and express everything else with computed values. When a computed value stops being read, its dependencies are released.',
      'Effects belong to an owner. A component-scoped effect is disposed when the component unmounts, along with every nested effect it created. Leaks usually come from effects created outside any owner, so keep effect creation inside components or explicit roots.',
    ],
  },
  {
    slug: 'routing-by-files',
    title: 'File-based routing without surprises',
    excerpt:
      'Static segments beat dynamic ones, catch-alls come last, and layouts compose. The rules are small — here they are in full.',
    published: '2026-01-22',
    readingMinutes: 5,
    tag: 'Routing',
    body: [
      'Every file under the pages directory becomes a route. A file named index maps to its directory, a bracketed segment captures one URL segment, and a spread segment captures the rest of the path.',
      'Precedence is deterministic: static before dynamic, dynamic before catch-all. Two files that would produce the same pattern are rejected when routes are discovered, so the failure happens at build time rather than on a random request.',
      'Layouts are the composition primitive. A layout file applies to every route beneath it, receives the page as children, and keeps its own state across navigation. That is what makes a persistent sidebar or player possible without a client-side router configuration file.',
    ],
  },
  {
    slug: 'actions-and-forms',
    title: 'Forms that work before JavaScript loads',
    excerpt:
      'Progressive enhancement is not nostalgia. A form that posts to a server action is simpler and more resilient than one that does not.',
    published: '2026-01-09',
    readingMinutes: 7,
    tag: 'Forms',
    body: [
      'A form in this framework posts to a route action by default. The server validates the payload, returns field errors or a redirect, and re-renders the page. Everything works with JavaScript disabled.',
      'When JavaScript is available, the same form is intercepted, sent as a data request, and the response is applied without a full page reload. The server code is identical in both paths, which means there is only one validation implementation to test.',
      'Pending states come from the form status, not from a local boolean. Submit buttons disable themselves while the request is in flight, so double submits are prevented by construction rather than by discipline.',
    ],
  },
];

export function listPosts(): Post[] {
  return [...posts].sort((a, b) => b.published.localeCompare(a.published));
}

export function findPost(slug: string): Post | undefined {
  return posts.find((post) => post.slug === slug);
}

export function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
