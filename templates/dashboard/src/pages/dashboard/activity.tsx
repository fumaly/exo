import { component } from '@fumaly/exo';
import { useLoaderData } from '@fumaly/exo/router';
import { type ActivityEntry, activity } from '../../lib/dashboard-data';

export const metadata = {
  title: 'Activity',
  description: 'Recent events across the workspace.',
};

interface ActivityData {
  entries: ActivityEntry[];
  total: number;
}

export const loader = async (): Promise<ActivityData> => {
  // Simulate async work so the loading boundary would be visible on navigation.
  await new Promise((resolve) => setTimeout(resolve, 60));
  return { entries: activity, total: activity.length };
};

export default component(function Activity() {
  const data = useLoaderData<ActivityData>();

  return (
    <>
      <header class="panel-header">
        <div>
          <h1>Activity</h1>
          <p class="panel-sub">{data.total} events in the last 12 hours</p>
        </div>
      </header>

      <ol class="timeline">
        {data.entries.map((entry) => (
          <li class="timeline-item">
            <time>{entry.time}</time>
            <p>
              <strong>{entry.actor}</strong> {entry.action} <em>{entry.target}</em>
            </p>
          </li>
        ))}
      </ol>
    </>
  );
});
