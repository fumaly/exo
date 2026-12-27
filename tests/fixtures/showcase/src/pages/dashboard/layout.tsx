import { component, type Props, useLoaderData } from '@fumaly/exo';

export async function loader() {
  return { user: 'Ada Lovelace' };
}

export default component(function DashboardLayout({ children }: Props) {
  const data = useLoaderData<{ user: string }>();
  return (
    <section class="dashboard">
      <aside class="sidebar" id="sidebar">
        Signed in as {data?.user}
        <nav>
          <a href="/dashboard">Overview</a>
          <a href="/dashboard/settings">Settings</a>
        </nav>
      </aside>
      <div>{children}</div>
    </section>
  );
});
