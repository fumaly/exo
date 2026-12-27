import { component, type Props } from '@fumaly/exo';
import { Link } from '@fumaly/exo/router';
import './app.css';

export default component(function App({ children }: Props) {
  return (
    <div class="page">
      <header class="topbar">
        <strong>Acme Console</strong>
        <nav>
          <Link href="/">Home</Link>
          <Link href="/dashboard">Dashboard</Link>
          <Link href="/dashboard/settings">Settings</Link>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
});
