export async function POST({ request }: { request: Request }) {
  const body = await request.json();
  return Response.json({ echo: body }, { status: 201 });
}
