import { component, type Props } from '@fumaly/exo';

export default component(function App({ children }: Props) {
  return (
    <div class="page">
      <header>
        <h1>@fumaly/exo — full-stack example</h1>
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
