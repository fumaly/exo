import { component, type Props } from '@fumaly/exo';
import './app.css';

export default component(function App({ children }: Props) {
  return (
    <div class="app">
      <header>
        <strong>Showcase</strong>
        <nav>
          <a href="/">Home</a>
          <a href="/dashboard">Dashboard</a>
          <a href="/docs">Docs</a>
          <a href="/blog/hello">Blog</a>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
});
