import { component } from 'jango.js';

/** A tiny shared component used by the homepage. */
export default component(function Greeting({ name }: { name: string }) {
  return <p class="greeting">Hello, {name}!</p>;
});
