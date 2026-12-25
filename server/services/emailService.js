/**
 * Email Service — Sends password reset emails via:
 * 1. Resend HTTPS API (RESEND_API_KEY) — zero npm dependencies, works on all cPanel hosts
 * 2. Explicit SMTP (SMTP_HOST, SMTP_USER, SMTP_PASS) via Nodemailer (Gmail App Password / cPanel mail)
 * 3. Local sendmail / Exim on cPanel Linux servers (if available)
 */

const fs = require('fs');

function buildEmailContent({ username, displayName, code }) {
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
    'Our Space'
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 28px; background: #141219; color: #f4f4f5; border-radius: 24px; border: 1px solid rgba(244, 114, 182, 0.28);">
      <div style="text-align: center; margin-bottom: 20px;">
        <h2 style="margin: 0; font-size: 22px; color: #f472b6;">Our Space</h2>
        <p style="margin: 4px 0 0; font-size: 12px; color: #a1a1aa;">A private space for two</p>
      </div>
      <p style="font-size: 14px; color: #e4e4e7; line-height: 1.6;">
        Halo <strong>${name}</strong> (<span style="color: #f472b6;">@${username}</span>),
      </p>
      <p style="font-size: 14px; color: #d4d4d8; line-height: 1.6;">
        Kami menerima permintaan untuk mereset password akun Anda. Gunakan kode verifikasi 6 digit berikut di halaman reset password:
      </p>
      <div style="margin: 24px 0; padding: 18px; background: #1e1b26; border: 1.5px dashed #f472b6; border-radius: 16px; text-align: center;">
        <span style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #f472b6; font-family: monospace;">${code}</span>
      </div>
      <p style="font-size: 12px; color: #a1a1aa; text-align: center;">
        Kode ini berlaku selama <strong>15 menit</strong>.
      </p>
      <hr style="border: none; border-top: 1px solid rgba(255,255,255,0.08); margin: 20px 0;" />
      <p style="font-size: 11px; color: #71717a; text-align: center; margin: 0;">
        Jika Anda tidak merasa meminta reset password, abaikan email ini.
      </p>
    </div>
  `;

  return { subject, text, html };
}

async function sendViaResend({ from, to, subject, text, html }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM || from || 'Our Space <onboarding@resend.dev>',
      to: [to],
      subject,
      text,
      html
    })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Resend API error (${res.status}): ${data.message || data.error || 'Unknown error'}`);
  }
  return { sent: true, method: 'resend', messageId: data.id };
}

async function sendViaSmtp({ from, to, subject, text, html }) {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    return null;
  }

  let nodemailer;
  try {
    nodemailer = require('nodemailer');
  } catch {
    throw new Error('Package "nodemailer" belum terinstall. Klik "Run NPM Install" di cPanel Setup Node.js App atau gunakan RESEND_API_KEY.');
  }

  const port = parseInt(process.env.SMTP_PORT || '465', 10);
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465;

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    },
    tls: {
      rejectUnauthorized: process.env.SMTP_REJECT_UNAUTHORIZED === 'true'
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000
  });

  const info = await transporter.sendMail({ from, to, subject, text, html });
  return { sent: true, method: 'smtp', messageId: info?.messageId };
}

async function sendViaSendmail({ from, to, subject, text, html }) {
  const sendmailPath = process.env.SENDMAIL_PATH || '/usr/sbin/sendmail';
  if (!fs.existsSync(sendmailPath)) {
    return null;
  }

  let nodemailer;
  try {
    nodemailer = require('nodemailer');
  } catch {
    return null;
  }

  const transporter = nodemailer.createTransport({
    sendmail: true,
    newline: 'unix',
    path: sendmailPath
  });

  const info = await transporter.sendMail({ from, to, subject, text, html });
  return { sent: true, method: 'sendmail', messageId: info?.messageId };
}

/**
 * Generic email sender using Resend -> SMTP -> sendmail fallback chain
 */
async function sendCustomEmail({ to, subject, text, html }) {
  const from = process.env.SMTP_FROM || process.env.SMTP_USER || 'Our Space <noreply@ourverse.my.id>';

  if (process.env.NODE_ENV === 'test' && !process.env.SMTP_HOST && !process.env.RESEND_API_KEY) {
    return { sent: true, method: 'simulated', simulated: true };
  }

  const errors = [];

  // 1. Try Resend HTTPS API (best for cPanel — never blocked by SMTP firewalls)
  if (process.env.RESEND_API_KEY) {
    try {
      const res = await sendViaResend({ from, to, subject, text, html });
      if (res) return res;
    } catch (err) {
      errors.push(err.message);
    }
  }

  // 2. Try Explicit SMTP (cPanel mail.ourverse.my.id or Gmail App Password)
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    try {
      const res = await sendViaSmtp({ from, to, subject, text, html });
      if (res) return res;
    } catch (err) {
      errors.push(`SMTP: ${err.message}`);
    }
  }

  // 3. Fallback to local sendmail on cPanel
  try {
    const res = await sendViaSendmail({ from, to, subject, text, html });
    if (res) return res;
  } catch (err) {
    errors.push(`Sendmail: ${err.message}`);
  }

  const detail = errors.length > 0
    ? errors.join(' | ')
    : 'Belum ada RESEND_API_KEY atau SMTP_HOST/SMTP_USER/SMTP_PASS di environment cPanel.';
  throw new Error(detail);
}

/**
 * Send password reset verification code to user's email
 */
async function sendPasswordResetEmail({ to, username, displayName, code }) {
  const content = buildEmailContent({ username, displayName, code });
  const result = await sendCustomEmail({ to, ...content });
  return { ...result, code: result.simulated ? code : undefined };
}

module.exports = {
  sendPasswordResetEmail,
  sendCustomEmail
};
