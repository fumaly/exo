import { component } from '@fumaly/exo';

export default component(function DashboardError({ error }: { error: unknown }) {
  return (
    <div class="error-box">
      <h1 id="dashboard-error">Dashboard failed</h1>
      <p id="dashboard-error-message">{error instanceof Error ? error.message : String(error)}</p>
    </div>
  );
});
