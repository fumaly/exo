export const metadata = { title: 'API example' };

export default function Home() {
  return (
    <section>
      <h2>Endpoints</h2>
      <ul>
        <li>
          <code>GET /api/users?limit=2</code> — list users
        </li>
        <li>
          <code>POST /api/users</code> — create a user (JSON body)
        </li>
        <li>
          <code>GET /api/users/1</code> — fetch one user
        </li>
        <li>
          <code>PUT /api/users/1</code> — update a user
        </li>
        <li>
          <code>DELETE /api/users/1</code> — remove a user
        </li>
      </ul>
    </section>
  );
}
