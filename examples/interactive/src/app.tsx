import { component, type Props } from 'jango.js';

export default component(function App({ children }: Props) {
  return (
    <div class="page">
      <header>
        <h1>jango.js: interactive example</h1>
        <nav>
          <a href="/">Counter</a>
          <a href="/todos">Todos</a>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
});
