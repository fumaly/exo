import { component } from '@fumaly/exo';
import { useLoaderData } from '@fumaly/exo/router';
import { PostCard } from '../components/PostCard';
import { listPosts, type Post } from '../lib/posts';

export const metadata = {
  title: 'Writing',
  description: 'Essays on rendering, reactivity and the design of small frameworks.',
};

interface IndexData {
  posts: Post[];
}

export const loader = (): IndexData => ({ posts: listPosts() });

export default component(function Index() {
  const data = useLoaderData<IndexData>();

  return (
    <>
      <section class="intro">
        <h1>Notes on building a web framework</h1>
        <p>
          Four essays about rendering, reactivity, routing and forms — written while building exo.
        </p>
      </section>

      <section class="post-list" aria-label="Articles">
        {data.posts.map((post) => (
          <PostCard post={post} />
        ))}
      </section>
    </>
  );
});
