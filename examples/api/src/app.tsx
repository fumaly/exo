import { component, type Props } from 'jango-web';

export default component(function App({ children }: Props) {
  return (
    <div class="page">
      <h1>Jango: API example</h1>
      <p>Try the endpoints below with curl, fetch or your browser.</p>
      {children}
    </div>
  );
});
