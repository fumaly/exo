import { component, type Props } from '@fumaly/exo';
import { Link } from '@fumaly/exo/router';
import './app.css';

export default component(function App({ children }: Props) {
  return (
    <div class="page">
      <a class="skip-link" href="#main">
        Skip to content
      </a>
      <header class="masthead">
        <div class="masthead-inner">
          <Link class="masthead-title" href="/">
            __EXO_APP_TITLE__
          </Link>
          <nav class="masthead-nav" aria-label="Sections">
            <Link href="/">Writing</Link>
            <a href="https://github.com/fumaly/exo" target="_blank" rel="noreferrer">
              About the framework
            </a>
          </nav>
        </div>
      </header>
      <main id="main" class="content">
        {children}
      </main>
      <footer class="colophon">
        <p>Published with exo. Loaders run on the server; navigation stays instant.</p>
      </footer>
    </div>
  );
});
