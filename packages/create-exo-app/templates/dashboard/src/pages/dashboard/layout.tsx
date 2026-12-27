import { component, type Props } from '@fumaly/exo';
import { Link, useRoute } from '@fumaly/exo/router';

const links = [
  { href: '/dashboard', label: 'Overview' },
  { href: '/dashboard/activity', label: 'Activity' },
];

export default component(function DashboardLayout({ children }: Props) {
  const route = useRoute();

  return (
    <div class="workspace">
      <aside class="sidebar">
        <p class="sidebar-title">Workspace</p>
        <nav aria-label="Dashboard">
          {links.map((link) => (
            <Link
              href={link.href}
              class={route.path === link.href ? 'side-link active' : 'side-link'}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div class="sidebar-note">
          <p>Data below is loaded per route.</p>
          <p class="sidebar-note-small">Loaders run on the server on first load.</p>
        </div>
      </aside>
      <section class="panel">{children}</section>
    </div>
  );
});
