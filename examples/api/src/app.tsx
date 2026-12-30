import { component, type Props } from 'jango.js';

export default component(function App({ children }: Props) {
  return (
    <div class="page">
      <h1>jango.js: API example</h1>
      <p>Try the endpoints below with curl, fetch or your browser.</p>
      {children}
    </div>
  );
});
