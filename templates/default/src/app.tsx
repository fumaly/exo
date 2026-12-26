import { component, type Props } from '@fumaly/exo';
import './app.css';

/**
 * The app layout wraps every page. It receives the current route props
 * plus the matched page as `children`.
 */
export default component(function App({ children }: Props) {
  return (
    <div class="exo-app">
      <header class="exo-header">
        <a class="exo-logo" href="/">
          <span class="exo-logo-mark">▲</span>
          <span>__EXO_APP_NAME__</span>
        </a>
        <nav class="exo-nav">
          <a href="/">Home</a>
          <a href="/about">About</a>
        </nav>
      </header>
      <main class="exo-main">{children}</main>
      <footer class="exo-footer">
        <span>
          Built with <a href="https://github.com/fumaly/exo">@fumaly/exo</a>
        </span>
      </footer>
    </div>
  );
});
