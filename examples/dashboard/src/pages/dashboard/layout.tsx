import { component, type Props, useLoaderData } from '@fumaly/exo';
import { Link } from '@fumaly/exo/router';

export async function loader() {
  return { user: 'Ada Lovelace', plan: 'Team' };
}

export default component(function DashboardLayout({ children }: Props) {
  const data = useLoaderData<{ user: string; plan: string }>();
  return (
    <section class="dashboard">
      <aside class="sidebar" id="sidebar">
        <strong>{data?.user}</strong>
        <p>{data?.plan} plan</p>
        <nav>
          <Link href="/dashboard">Overview</Link>
          <Link href="/dashboard/settings">Settings</Link>
        </nav>
      </aside>
      <div>{children}</div>
    </section>
  );
});
