import { component, type Props } from 'exo.js';
import './app.css';

export default component(function App({ children }: Props) {
  return (
    <div class="app">
      <nav>
        <a href="/">Home</a>
        <a href="/about">About</a>
      </nav>
      <main>{children}</main>
    </div>
  );
});
