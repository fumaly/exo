import { component } from '@fumaly/exo';
import type { Project } from '../lib/dashboard-data';

const LABELS: Record<Project['status'], string> = {
  'on-track': 'On track',
  'at-risk': 'At risk',
  paused: 'Paused',
};

export const StatusPill = component(function StatusPill(props: { status: Project['status'] }) {
  return <span class={`pill pill-${props.status}`}>{LABELS[props.status]}</span>;
});
