import { component, type Props } from '@fumaly/exo';
import { Link } from '@fumaly/exo/router';
import './app.css';

export default component(function App({ children }: Props) {
  return (
    <div class="page">
      <a class="skip-link" href="#main">
        Skip to content
      </a>
      <header class="header">
        <div class="header-inner">
          <Link class="brand" href="/">
            <span class="brand-dot" aria-hidden="true" />
            __EXO_APP_TITLE__
          </Link>
          <nav class="nav" aria-label="Forms">
            <Link href="/">Contact</Link>
            <Link href="/feedback">Feedback</Link>
          </nav>
        </div>
      </header>
      <main id="main" class="content">
        {children}
      </main>
      <footer class="footer">
        <p>Both forms validate on the server. The first also works without JavaScript.</p>
      </footer>
    </div>
  );
});
