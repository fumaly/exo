/** GET /api/hello — a JSON endpoint. */
export function GET() {
  return Response.json({
    hello: 'world',
    framework: '@fumaly/exo',
    time: new Date().toISOString(),
  });
}
