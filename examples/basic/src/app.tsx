import { component, type Props } from 'jango.js';
import './app.css';
import './app.css';

export default component(function App({ children }: Props) {
  return (
    <div class="page">
      <header>
        <h1>jango.js: basic example</h1>
        <nav>
          <a href="/">Home</a>
          <a href="/about">About</a>
        </nav>
      </header>
      <main>{children}</main>
      <footer>Shared components, pages and CSS.</footer>
    </div>
  );
});
