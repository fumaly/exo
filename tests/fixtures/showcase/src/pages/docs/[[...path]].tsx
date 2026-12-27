import { useLoaderData } from '@fumaly/exo';

export async function loader({ params }: { params: Record<string, string> }) {
  return { rest: params.path ?? '' };
}

export default function Docs() {
  const data = useLoaderData<{ rest: string }>();
  const segments = (data?.rest ?? '').split('/').filter((part) => part !== '');
  return (
    <section>
      <h1 id="docs">Docs</h1>
      <p id="doc-depth">{segments.length}</p>
      <p id="doc-path">{segments.join(' > ')}</p>
    </section>
  );
}
