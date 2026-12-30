import { component, type Props } from 'jango.js';
import './app.css';

export default component(function App({ children }: Props) {
  return (
    <div class="page">
      <header>
        <h1>jango.js forms</h1>
        <nav>
          <a href="/">Forms demo</a>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
});
