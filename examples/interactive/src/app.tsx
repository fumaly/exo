import { component, type Props } from 'jango-web';

export default component(function App({ children }: Props) {
  return (
    <div class="page">
      <header>
        <h1>Jango: interactive example</h1>
        <nav>
          <a href="/">Counter</a>
          <a href="/todos">Todos</a>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
});
