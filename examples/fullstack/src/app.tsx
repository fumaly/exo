import { component, type Props } from 'jango.js';

export default component(function App({ children }: Props) {
  return (
    <div class="page">
      <header>
        <h1>jango.js: full-stack example</h1>
        <nav>
          <a href="/">Home</a>
          <a href="/blog">Blog</a>
          <a href="/api/posts">API</a>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
});
