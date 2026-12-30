import { component, type Props } from 'jango-web';
import { Link } from 'jango-web/router';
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
            __JANGO_APP_TITLE__
          </Link>
          <nav class="masthead-nav" aria-label="Sections">
            <Link href="/">Writing</Link>
            <a href="https://github.com/fumaly/jango" target="_blank" rel="noreferrer">
              About the framework
            </a>
          </nav>
        </div>
      </header>
      <main id="main" class="content">
        {children}
      </main>
      <footer class="colophon">
        <p>Published with jango. Loaders run on the server; navigation stays instant.</p>
      </footer>
    </div>
  );
});
