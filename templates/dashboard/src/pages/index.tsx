import { component } from '@fumaly/exo';
import { Link } from '@fumaly/exo/router';

export const metadata = {
  title: 'Workspace',
  description: 'An exo dashboard with nested layouts and server-loaded data.',
};

export default component(function Home() {
  return (
    <section class="landing">
      <p class="eyebrow">Dashboard template</p>
      <h1>Operations, without the noise.</h1>
      <p class="lede">
        A two-level layout, a shared sidebar, loaders that run on the server and client navigation
        that keeps the shell in place.
      </p>
      <Link class="cta" href="/dashboard">
        Open the dashboard <span aria-hidden="true">→</span>
      </Link>
    </section>
  );
});
