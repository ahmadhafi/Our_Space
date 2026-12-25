/**
 * Email Service — Sends password reset emails via Nodemailer
 * Supports:
 * 1. Explicit SMTP configuration (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS)
 * 2. Local sendmail / Exim on cPanel Linux servers
 */

function createTransporter() {
  let nodemailer;
  try {
    nodemailer = require('nodemailer');
  } catch (err) {
    throw new Error('Package "nodemailer" is not installed yet. Click "Run NPM Install" in cPanel Setup Node.js App.');
  }

  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465 || process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
  }

  // Fallback to local sendmail (available out-of-the-box on cPanel servers)
  return nodemailer.createTransport({
    sendmail: true,
    newline: 'unix',
    path: process.env.SENDMAIL_PATH || '/usr/sbin/sendmail'
  });
}

/**
 * Send password reset verification code to user's email
 * @param {object} params
 * @param {string} params.to - Recipient email address
 * @param {string} params.username - Username
 * @param {string} params.displayName - Display name
 * @param {string} params.code - 6-digit reset code
 */
async function sendPasswordResetEmail({ to, username, displayName, code }) {
  const fromAddress = process.env.SMTP_FROM || process.env.SMTP_USER || 'Our Space <noreply@ourverse.my.id>';
  const name = displayName || username;

  const subject = `[Our Space] Kode Reset Password Anda: ${code}`;
  const text = [
    `Halo ${name} (@${username}),`,
    '',
    'Kami menerima permintaan untuk mereset password akun Our Space Anda.',
    '',
    `Kode Verifikasi Reset Password Anda adalah: ${code}`,
    '',
    'Kode ini berlaku selama 15 menit. Masukkan kode tersebut pada halaman Login Our Space untuk membuat password baru.',
    '',
    'Jika Anda tidak meminta reset password, abaikan email ini.',
    '',
    'Salam hangat,',
    'Our Space ✨'
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 28px; background: #141414; color: #ffffff; border-radius: 24px; border: 1px solid #2a2a2a;">
      <div style="text-align: center; margin-bottom: 20px;">
        <h2 style="margin: 0; font-size: 22px; color: #FFFC00;">Our Space ✨</h2>
        <p style="margin: 4px 0 0; font-size: 12px; color: #9ca3af;">A private space for two</p>
      </div>
      <p style="font-size: 14px; color: #e5e7eb; line-height: 1.6;">
        Halo <strong>${name}</strong> (<span style="color: #FFFC00;">@${username}</span>),
      </p>
      <p style="font-size: 14px; color: #d1d5db; line-height: 1.6;">
        Kami menerima permintaan untuk mereset password akun Anda. Gunakan kode verifikasi 6 digit berikut di halaman reset password:
      </p>
      <div style="margin: 24px 0; padding: 18px; background: #1f1f1f; border: 2px dashed #FFFC00; border-radius: 16px; text-align: center;">
        <span style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #FFFC00; font-family: monospace;">${code}</span>
      </div>
      <p style="font-size: 12px; color: #9ca3af; text-align: center;">
        Kode ini berlaku selama <strong>15 menit</strong>.
      </p>
      <hr style="border: none; border-top: 1px solid #2a2a2a; margin: 20px 0;" />
      <p style="font-size: 11px; color: #6b7280; text-align: center; margin: 0;">
        Jika Anda tidak merasa meminta reset password, abaikan email ini.
      </p>
    </div>
  `;

  // In test environment without SMTP, skip network send and return simulated delivery
  if (process.env.NODE_ENV === 'test' && !process.env.SMTP_HOST) {
    return { sent: true, simulated: true, code };
  }

  const transporter = createTransporter();
  const info = await transporter.sendMail({
    from: fromAddress,
    to,
    subject,
    text,
    html
  });

  return { sent: true, messageId: info?.messageId };
}

module.exports = {
  sendPasswordResetEmail
};
