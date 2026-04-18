import nodemailer from 'nodemailer';

function escapeHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function getTransport() {
  if (!process.env.SMTP_HOST) {
    return nodemailer.createTransport({ jsonTransport: true });
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT || '587'),
    secure: process.env.SMTP_PORT === '465',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

export async function sendPasswordResetEmail(to, token) {
  const transport = getTransport();
  const resetUrl = `${process.env.APP_URL}/reset-password?token=${token}`;

  const info = await transport.sendMail({
    from: `"NovaPickle" <${process.env.SMTP_USER || 'noreply@novapickle.app'}>`,
    to,
    subject: 'Reset Your NovaPickle Password',
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #4CAF50;">NovaPickle Password Reset</h2>
        <p>Click the link below to reset your password. This link expires in 1 hour.</p>
        <a href="${resetUrl}" style="display: inline-block; background: #F5E642; color: #111; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold;">
          Reset Password
        </a>
        <p style="color: #999; font-size: 12px; margin-top: 24px;">If you didn't request this, ignore this email.</p>
      </div>
    `,
  });

  if (process.env.NODE_ENV !== 'production') {
    console.log('[EMAIL MOCK] Password reset sent to:', to, '| URL:', resetUrl);
    if (info.message) console.log(JSON.parse(info.message));
  }
}

export async function sendWelcomeEmail(to, firstName) {
  const transport = getTransport();
  await transport.sendMail({
    from: `"NovaPickle" <${process.env.SMTP_USER || 'noreply@novapickle.app'}>`,
    to,
    subject: 'Welcome to NovaPickle!',
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #4CAF50;">Welcome to NovaPickle, ${escapeHtml(firstName)}!</h2>
        <p>You're now part of the Loudoun County pickleball community.</p>
        <p>Matchmaking runs Monday through Thursday at 6:00 AM. Rack up wins to qualify for the weekend tournament!</p>
        <a href="${process.env.APP_URL}" style="display: inline-block; background: #F5E642; color: #111; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold;">
          Open NovaPickle
        </a>
      </div>
    `,
  });
}
