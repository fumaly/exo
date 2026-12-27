import { component } from '@fumaly/exo';
import type { Metric } from '../lib/dashboard-data';

export const StatCard = component(function StatCard(props: { metric: Metric }) {
  const { metric } = props;
  return (
    <article class="stat">
      <p class="stat-label">{metric.label}</p>
      <p class="stat-value">{metric.value}</p>
      <p class={`stat-delta ${metric.trend}`}>
        <span aria-hidden="true">{metric.trend === 'up' ? '▲' : '▼'}</span> {metric.delta}
        <span class="stat-period"> vs last week</span>
      </p>
    </article>
  );
});
