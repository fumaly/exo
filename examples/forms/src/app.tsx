import { component, type Props } from 'jango-web';
import './app.css';

export default component(function App({ children }: Props) {
  return (
    <div class="page">
      <header>
        <h1>Jango forms</h1>
        <nav>
          <a href="/">Forms demo</a>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
});
