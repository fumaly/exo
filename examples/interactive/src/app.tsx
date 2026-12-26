import { component, type Props } from 'exo.js';

export default component(function App({ children }: Props) {
  return (
    <div class="page">
      <header>
        <h1>exo.js — interactive example</h1>
        <nav>
          <a href="/">Counter</a>
          <a href="/todos">Todos</a>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
});
