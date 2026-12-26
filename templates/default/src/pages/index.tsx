import Counter from '../components/Counter';

export const metadata = {
  description: 'A new @fumaly/exo application — welcome aboard.',
};

export default function Home() {
  return (
    <section>
      <h1>
        Welcome to <span class="exo-accent">@fumaly/exo</span>
      </h1>
      <p class="exo-lead">
        A full-stack JavaScript framework with JSX components, reactive state, file-based routing,
        server-side rendering and hydration.
      </p>
      <h2>Try it live</h2>
      <p>
        This counter is server-rendered and hydrated in the browser. Click it — reactive state
        updates the DOM without a page reload:
      </p>
      <Counter />
      <h2>What is in this app?</h2>
      <ul class="exo-list">
        <li>
          <code>src/pages/index.tsx</code> — this page (route <code>/</code>)
        </li>
        <li>
          <code>src/pages/about.tsx</code> — another page (route <code>/about</code>)
        </li>
        <li>
          <code>src/pages/api/hello.ts</code> — an API route (route <code>/api/hello</code>)
        </li>
        <li>
          <code>src/components/Counter.tsx</code> — a reactive component
        </li>
      </ul>
      <p>
        Run <code>exo routes</code> to list every route in this project, and edit any file to see
        the dev server rebuild instantly.
      </p>
    </section>
  );
}
