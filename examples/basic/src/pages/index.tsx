import Greeting from '../components/Greeting';

export const metadata = { description: 'The basic example homepage.' };

export default function Home() {
  return (
    <section>
      <h2>Home</h2>
      <Greeting name="world" />
      <p>
        This page is server-rendered and hydrated in the browser. Edit any file in <code>src/</code>{' '}
        and the dev server reloads automatically.
      </p>
    </section>
  );
}
