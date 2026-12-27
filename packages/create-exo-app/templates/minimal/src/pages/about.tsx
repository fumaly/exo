import { component } from '@fumaly/exo';
import { Link } from '@fumaly/exo/router';

export const metadata = {
  title: 'About',
  description: 'Where this project lives and how it is structured.',
};

export default component(function About() {
  return (
    <article class="prose">
      <p class="eyebrow">About</p>
      <h1>Project layout</h1>
      <p>
        Routes live in <code>src/pages</code>. Every file becomes a URL, so{' '}
        <code>src/pages/index.tsx</code> serves <code>/</code> and this file serves{' '}
        <code>/about</code>. Layouts, loaders, actions and error boundaries are exported from those
        modules.
      </p>
      <ul>
        <li>
          <code>src/app.tsx</code> — the document shell wrapped around every page.
        </li>
        <li>
          <code>src/components</code> — reusable components.
        </li>
        <li>
          <code>exo.config.ts</code> — application name, ports and build options.
        </li>
      </ul>
      <p>
        Next step: add a loader to a page and read its data with <code>useLoaderData()</code>. The
        dashboard and blog templates show that in practice.
      </p>
      <p>
        <Link href="/">Back to home</Link>
      </p>
    </article>
  );
});
