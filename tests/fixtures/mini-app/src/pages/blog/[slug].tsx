export default function BlogPost({ params }: { params: Record<string, string> }) {
  return (
    <article>
      <h1>Post: {params.slug}</h1>
    </article>
  );
}
