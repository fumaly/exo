import { component } from 'jango.js';

export default component(function Loading() {
  return (
    <div class="loading" role="status">
      Loading workspace data…
    </div>
  );
});
