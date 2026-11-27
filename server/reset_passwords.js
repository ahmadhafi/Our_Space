#!/usr/bin/env node
/**
 * Account Recovery & Password Reset Utility (PostgreSQL)
 *
 * Usage:
 *   node server/reset_passwords.js <username> <new_password> [email]
 *
 * Examples:
 *   node server/reset_passwords.js hafi sayanglila
 *   node server/reset_passwords.js hafi sayanglila hafi@gmail.com
 *   node server/reset_passwords.js   (resets hafi -> sayanglila, lila -> password123)
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });
const bcrypt = require('bcrypt');
const { getDb, ensureInitialized } = require('./db/connection');

async function resetPasswords() {
  await ensureInitialized();
  const db = getDb();

  const [, , targetUser, newPassword, newEmail] = process.argv;

  if (targetUser) {
    const pwd = newPassword || (targetUser.toLowerCase() === 'hafi' ? 'sayanglila' : 'password123');
    const hashed = await bcrypt.hash(pwd, 10);

    const { rows } = await db.query('SELECT id, username, email FROM users WHERE LOWER(username) = LOWER($1)', [targetUser]);
    if (rows.length === 0) {
      console.error(`❌ User "${targetUser}" tidak ditemukan di database.`);
      process.exit(1);
    }

    const user = rows[0];
    if (newEmail) {
      await db.query('UPDATE users SET password_hash = $1, email = $2 WHERE id = $3', [hashed, newEmail.trim().toLowerCase(), user.id]);
      console.log(`✅ Password untuk @${user.username} berhasil di-reset menjadi: "${pwd}"`);
      console.log(`✅ Email untuk @${user.username} berhasil diatur menjadi: "${newEmail.trim().toLowerCase()}"`);
    } else {
      await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hashed, user.id]);
      console.log(`✅ Password untuk @${user.username} berhasil di-reset menjadi: "${pwd}"`);
    }
  } else {
    // Reset default accounts
    const hashHafi = await bcrypt.hash('sayanglila', 10);
    const hashLila = await bcrypt.hash('password123', 10);

    await db.query("UPDATE users SET password_hash = $1 WHERE LOWER(username) = 'hafi'", [hashHafi]);
    await db.query("UPDATE users SET password_hash = $1 WHERE LOWER(username) = 'lila'", [hashLila]);

    console.log('✅ Password berhasil di-reset ke default:');
    console.log('   - hafi : sayanglila');
    console.log('   - lila : password123');
  }

  await db.end();
}

resetPasswords().catch((err) => {
  console.error('❌ Error resetting password:', err.message);
  process.exit(1);
});
