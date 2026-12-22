// Usage: npm run make-superadmin -- you@example.com   (log in once first, so the account exists here)
// Only for us. The admins of a customer are made in the app.
import { get, run } from './db.js';

const [role, email] = process.argv.slice(2);
if (!email) {
  console.error('Usage: npm run make-superadmin -- you@example.com');
  process.exit(1);
}
const user = await get('SELECT id FROM users WHERE email = ?', email.trim().toLowerCase());
if (!user) console.error('No such account. Register and log in once in the app, then run this again.');
else {
  await run(`UPDATE users SET role = ?${role === 'superadmin' ? ", org_id = NULL, status = 'active'" : ''} WHERE id = ?`, role, user.id);
  console.log(`${email} is now ${role}. Log out and in again.`);
}
process.exit(user ? 0 : 1);
