import { useLoaderData } from '@fumaly/exo';
import { findPost, type Post } from '../../lib/data';

export async function loader({ params }: { params: Record<string, string> }) {
  const post = findPost(params.slug ?? '');
  return { post: post ?? null, slug: params.slug ?? '' };
}

export default function BlogPost() {
  const data = useLoaderData<{ post: Post | null; slug: string }>();
  if (data?.post === null || data?.post === undefined) {
    return <h1 id="post-missing">No post for {data?.slug}</h1>;
  }
  return (
    <article>
      <h1 id="post-title">{data.post.title}</h1>
      <p id="post-body">{data.post.body}</p>
    </article>
  );
}
