import Counter from '../components/Counter';

export const metadata = { description: 'Mini app home' };

export default function Home() {
  return (
    <section>
      <h1>Mini App</h1>
      <Counter />
    </section>
  );
}
