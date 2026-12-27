import { useLoaderData } from '@fumaly/exo';

export async function loader({ query }: { query: URLSearchParams }) {
  if (query.get('fail') === '1') {
    throw new Error('Dashboard loader exploded');
  }
  return { widgets: 3 };
}

export default function DashboardIndex() {
  const data = useLoaderData<{ widgets: number }>();
  return (
    <div>
      <h1 id="dashboard">Dashboard</h1>
      <p id="widgets">{data?.widgets}</p>
    </div>
  );
}
