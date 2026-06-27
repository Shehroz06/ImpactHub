const nodemailer = require('nodemailer');

const transport = process.env.NODE_ENV === 'test' ? null : nodemailer.createTransport({
  host:   process.env.SMTP_HOST || 'smtp.gmail.com',
  port:   Number(process.env.SMTP_PORT || 587),
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

const APP_URL = () => (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');

async function sendVerificationEmail(to, name, token) {
  const link = `${APP_URL()}/verify-email.html?token=${token}`;

  if (process.env.NODE_ENV !== 'production') {
    console.log(`[EMAIL] Verification link for ${to}: ${link}`);
  }

  if (!transport) return;

  await transport.sendMail({
    from:    `"ImpactHub" <${process.env.SMTP_USER}>`,
    to,
    subject: 'Verify your ImpactHub account',
    html: `
      <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:auto;padding:32px;background:#fff;border-radius:12px;border:1px solid #e5e7eb;">
        <h2 style="margin:0 0 8px;color:#111827;">Welcome to ImpactHub, ${name}!</h2>
        <p style="color:#6b7280;margin:0 0 24px;">Click the button below to verify your email address. The link expires in <strong>24 hours</strong>.</p>
        <a href="${link}" style="display:inline-block;background:#2563eb;color:#fff;padding:13px 28px;border-radius:8px;font-weight:700;text-decoration:none;">Verify Email</a>
        <p style="margin:20px 0 0;color:#9ca3af;font-size:13px;">If you didn't create this account you can safely ignore this email.</p>
        <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0 0;" />
        <p style="margin:12px 0 0;color:#9ca3af;font-size:12px;">&copy; 2025 ImpactHub</p>
      </div>
    `,
  });
}

module.exports = { sendVerificationEmail };
