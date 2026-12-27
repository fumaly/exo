/**
 * Reproducible micro-benchmarks for the published runtime bundle.
 *
 * Run `pnpm build && pnpm bench` from the repository root. Results depend on
 * the machine; compare runs on the same host and Node.js version.
 */
import { performance } from 'node:perf_hooks';
import { createElement, memo, state } from '../dist/index.js';
import { renderToString } from '../dist/server.js';

function measure(name, iterations, run) {
  for (let index = 0; index < Math.min(iterations, 50); index += 1) run(index);
  const started = performance.now();
  for (let index = 0; index < iterations; index += 1) run(index);
  const ms = performance.now() - started;
  return {
    name,
    iterations,
    ms: Number(ms.toFixed(2)),
    opsPerSecond: Math.round((iterations / ms) * 1000),
  };
}

const rows = Array.from({ length: 200 }, (_, index) =>
  createElement(
    'li',
    { key: String(index), class: index % 2 === 0 ? 'even' : 'odd' },
    `Row ${index}`,
  ),
);
const tree = createElement(
  'main',
  { class: 'bench' },
  createElement('h1', null, 'Benchmark'),
  createElement('ul', null, rows),
);

const reactivity = measure('reactivity: state -> memo -> read', 100_000, (index) => {
  const count = state(index % 10);
  const doubled = memo(() => count.value * 2);
  count.value += 1;
  if (doubled.value !== count.value * 2) throw new Error('memo mismatch');
});

const ssr = measure('ssr: renderToString 200-item list', 1_000, () => {
  const html = renderToString(tree);
  if (!html.includes('Row 199')) throw new Error('unexpected SSR output');
});

const results = {
  node: process.version,
  platform: process.platform,
  arch: process.arch,
  results: [reactivity, ssr],
};
for (const result of results.results) {
  console.log(
    `${result.name}: ${result.ms} ms for ${result.iterations} iterations (${result.opsPerSecond} ops/s)`,
  );
}
console.log(`\n${JSON.stringify(results, null, 2)}`);
