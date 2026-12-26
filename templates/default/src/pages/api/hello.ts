/** GET /api/hello — a JSON endpoint. */
export function GET() {
  return Response.json({
    hello: 'world',
    framework: 'exo.js',
    time: new Date().toISOString(),
  });
}
