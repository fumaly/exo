import { component, type Props } from '@fumaly/exo';

export default component(function App({ children }: Props) {
  return (
    <div class="page">
      <h1>@fumaly/exo — API example</h1>
      <p>Try the endpoints below with curl, fetch or your browser.</p>
      {children}
    </div>
  );
});
