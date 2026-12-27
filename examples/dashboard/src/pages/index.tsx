import { Link } from '@fumaly/exo/router';

export const metadata = {
  title: 'Acme Console',
  description: 'Nested layouts and loaders with @fumaly/exo.',
};

export default function Home() {
  return (
    <section>
      <h1>Acme Console</h1>
      <p>This example shows nested layouts, layout and page loaders, and client-side navigation.</p>
      <Link href="/dashboard">Open the dashboard</Link>
    </section>
  );
}
