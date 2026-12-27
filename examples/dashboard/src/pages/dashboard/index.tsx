import { useLoaderData } from '@fumaly/exo';

interface DashboardData {
  widgets: Array<{ label: string; value: string }>;
}

export async function loader(): Promise<DashboardData> {
  return {
    widgets: [
      { label: 'Open tickets', value: '12' },
      { label: 'Deploys today', value: '4' },
      { label: 'Error rate', value: '0.02%' },
    ],
  };
}

export default function Dashboard() {
  const data = useLoaderData<DashboardData>();
  return (
    <div>
      <h1 id="dashboard">Dashboard</h1>
      <p>The sidebar comes from the layout loader; these cards come from the page loader.</p>
      <div class="widgets">
        {(data?.widgets ?? []).map((widget) => (
          <article class="widget" key={widget.label}>
            <h2>{widget.label}</h2>
            <p>{widget.value}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
