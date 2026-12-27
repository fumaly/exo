import { component, type Props } from '@fumaly/exo';
import { Link } from '@fumaly/exo/router';
import './app.css';

export default component(function App({ children }: Props) {
  return (
    <div class="shell">
      <a class="skip-link" href="#main">
        Skip to content
      </a>
      <header class="topbar">
        <Link class="wordmark" href="/">
          <span class="wordmark-dot" aria-hidden="true" />
          __EXO_APP_TITLE__
        </Link>
        <nav class="topnav" aria-label="Account">
          <Link href="/dashboard">Workspace</Link>
          <a href="https://github.com/fumaly/exo" target="_blank" rel="noreferrer">
            Docs
          </a>
        </nav>
      </header>
      <main id="main" class="main">
        {children}
      </main>
    </div>
  );
});
