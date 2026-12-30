import { component, type Props } from 'jango-web';
import { Link } from 'jango-web/router';
import './app.css';

export default component(function App({ children }: Props) {
  return (
    <div class="shell">
      <a class="skip-link" href="#main">
        Skip to content
      </a>
      <header class="site-header">
        <Link class="brand" href="/">
          <span class="brand-mark" aria-hidden="true" />
          __JANGO_APP_TITLE__
        </Link>
        <nav class="site-nav" aria-label="Main">
          <Link href="/">Home</Link>
          <Link href="/about">About</Link>
        </nav>
      </header>
      <main id="main" class="content">
        {children}
      </main>
      <footer class="site-footer">
        <p>
          Built with <a href="https://github.com/fumaly/jango">jango</a>: components, routing and
          server rendering in one runtime.
        </p>
      </footer>
    </div>
  );
});
