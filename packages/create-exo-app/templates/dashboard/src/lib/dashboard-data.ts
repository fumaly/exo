/**
 * Example data for the dashboard. In a real application this module would
 * query a database from the route loader; keep secrets out of it because it
 * is bundled for the browser as well.
 */

export interface Metric {
  label: string;
  value: string;
  delta: string;
  trend: 'up' | 'down';
}

export interface Project {
  name: string;
  owner: string;
  status: 'on-track' | 'at-risk' | 'paused';
  progress: number;
  due: string;
}

export interface ActivityEntry {
  time: string;
  actor: string;
  action: string;
  target: string;
}

export const metrics: Metric[] = [
  { label: 'Active runs', value: '128', delta: '+12%', trend: 'up' },
  { label: 'Median latency', value: '184 ms', delta: '−9%', trend: 'down' },
  { label: 'Open incidents', value: '2', delta: '−1', trend: 'down' },
  { label: 'Weekly deploys', value: '37', delta: '+6', trend: 'up' },
];

export const projects: Project[] = [
  { name: 'Billing rewrite', owner: 'M. Okafor', status: 'on-track', progress: 72, due: 'Mar 14' },
  { name: 'Search relevance', owner: 'L. Chen', status: 'at-risk', progress: 41, due: 'Mar 21' },
  { name: 'Mobile onboarding', owner: 'A. Silva', status: 'on-track', progress: 88, due: 'Feb 28' },
  { name: 'Data retention', owner: 'R. Patel', status: 'paused', progress: 15, due: 'Apr 04' },
];

export const activity: ActivityEntry[] = [
  { time: '09:42', actor: 'Maya Okafor', action: 'promoted', target: 'billing-api v2.14.0' },
  { time: '09:18', actor: 'CI', action: 'blocked', target: 'search-e2e on main' },
  { time: '08:55', actor: 'Ravi Patel', action: 'commented on', target: 'Retention policy RFC' },
  { time: '08:31', actor: 'Lena Chen', action: 'opened', target: 'INC-2041 latency regression' },
  { time: '07:58', actor: 'Ana Silva', action: 'merged', target: '#4821 onboarding funnel' },
];
