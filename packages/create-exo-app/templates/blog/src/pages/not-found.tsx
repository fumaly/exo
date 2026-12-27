import { component } from '@fumaly/exo';
import { Link, useRoute } from '@fumaly/exo/router';

export const metadata = {
  title: 'Not found',
  description: 'That page does not exist.',
};

export default component(function NotFound() {
  const route = useRoute();

  return (
    <section class="not-found">
      <p class="eyebrow">404</p>
      <h1>That page does not exist.</h1>
      <p>
        Nothing is published at <code>{route.path}</code>. The article may have been renamed or
        never existed.
      </p>
      <Link class="read-more" href="/">
        Back to all articles
      </Link>
    </section>
  );
});
