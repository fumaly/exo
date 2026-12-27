import { component } from '@fumaly/exo';
import { Link } from '@fumaly/exo/router';
import { Counter } from '../components/Counter';

export const metadata = {
  title: 'Home',
  description: 'Your first exo page, rendered on the server and hydrated in the browser.',
};

export default component(function Home() {
  return (
    <section class="hero">
      <p class="eyebrow">exo application</p>
      <h1>Server rendered by default. Reactive where it matters.</h1>
      <p class="lede">
        This page was rendered on the server, then hydrated in the browser. Components below update
        in place without re-rendering the page.
      </p>
      <div class="actions">
        <Link class="button" href="/about">
          Read more
        </Link>
        <a
          class="button ghost"
          href="https://github.com/fumaly/exo"
          target="_blank"
          rel="noreferrer"
        >
          Documentation
        </a>
      </div>
      <Counter />
    </section>
  );
});
