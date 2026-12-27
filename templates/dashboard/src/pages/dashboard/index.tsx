import { component } from '@fumaly/exo';
import { useLoaderData } from '@fumaly/exo/router';
import { StatCard } from '../../components/StatCard';
import { StatusPill } from '../../components/StatusPill';
import { type Metric, metrics, type Project, projects } from '../../lib/dashboard-data';

export const metadata = {
  title: 'Overview',
  description: 'Key metrics and active projects.',
};

interface OverviewData {
  metrics: Metric[];
  projects: Project[];
  generatedAt: string;
}

export const loader = (): OverviewData => ({
  metrics,
  projects,
  generatedAt: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
});

export default component(function Overview() {
  const data = useLoaderData<OverviewData>();

  return (
    <>
      <header class="panel-header">
        <div>
          <h1>Overview</h1>
          <p class="panel-sub">Snapshot generated at {data.generatedAt}</p>
        </div>
      </header>

      <div class="stats">
        {data.metrics.map((metric) => (
          <StatCard metric={metric} />
        ))}
      </div>

      <section class="table-card" aria-labelledby="projects-heading">
        <div class="table-head">
          <h2 id="projects-heading">Active projects</h2>
          <span class="table-count">{data.projects.length} projects</span>
        </div>
        <table>
          <thead>
            <tr>
              <th scope="col">Project</th>
              <th scope="col">Owner</th>
              <th scope="col">Status</th>
              <th scope="col">Progress</th>
              <th scope="col">Due</th>
            </tr>
          </thead>
          <tbody>
            {data.projects.map((project) => (
              <tr>
                <th scope="row">{project.name}</th>
                <td>{project.owner}</td>
                <td>
                  <StatusPill status={project.status} />
                </td>
                <td>
                  <div
                    class="progress"
                    role="progressbar"
                    aria-valuenow={project.progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${project.name} progress`}
                  >
                    <span style={`width: ${project.progress}%`} />
                  </div>
                  <span class="progress-label">{project.progress}%</span>
                </td>
                <td>{project.due}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
});
