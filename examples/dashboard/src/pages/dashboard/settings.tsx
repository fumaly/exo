import { state } from '@fumaly/exo';

export const metadata = { title: 'Settings — Acme Console' };

export default function Settings() {
  const notifications = state(true);
  return (
    <div>
      <h1 id="settings">Settings</h1>
      <label>
        <input
          type="checkbox"
          checked={notifications.value}
          onChange={() => (notifications.value = !notifications.value)}
        />
        Email notifications
      </label>
      <p id="notification-state">{notifications.value ? 'Enabled' : 'Disabled'}</p>
    </div>
  );
}
