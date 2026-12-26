import { component, type Props } from '@fumaly/exo';
import './app.css';
import './app.css';

export default component(function App({ children }: Props) {
  return (
    <div class="page">
      <header>
        <h1>@fumaly/exo — basic example</h1>
        <nav>
          <a href="/">Home</a>
          <a href="/about">About</a>
        </nav>
      </header>
      <main>{children}</main>
      <footer>Shared components, pages and CSS — the fundamentals.</footer>
    </div>
  );
});
