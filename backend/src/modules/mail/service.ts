/**
 * Edge-Native HTTP Transactional Email Service Adapter
 * Mendukung Resend (utama, direkomendasikan dengan custom domain) & Brevo (kompatibel tanpa domain).
 * Menggunakan Web-Standard fetch() tanpa library SMTP berat (+0 KB bundle overhead).
 */

export interface MailEnv {
  RESEND_API_KEY?: string;
  BREVO_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_FROM_NAME?: string;
}

export interface SendMailInput {
  to: string;
  toName?: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendMailResult {
  sent: boolean;
  provider: 'resend' | 'brevo' | 'none';
  error?: string;
}

export async function sendTransactionalEmail(
  env: MailEnv,
  input: SendMailInput
): Promise<SendMailResult> {
  const fromEmail = (env.EMAIL_FROM || 'noreply@firenalytics.app').trim();
  const fromName = (env.EMAIL_FROM_NAME || 'Firenalytics Security').trim();

  // 1. Prioritas Utama: Resend HTTP API (Optimal untuk Cloudflare Workers & Custom Domain)
  if (env.RESEND_API_KEY && env.RESEND_API_KEY.trim()) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: `${fromName} <${fromEmail}>`,
          to: [input.to],
          subject: input.subject,
          html: input.html,
          text: input.text,
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        console.warn(`[Mail/Resend Warning] HTTP ${res.status}: ${errText.slice(0, 200)}`);
        return { sent: false, provider: 'resend', error: `Resend HTTP ${res.status}` };
      }

      return { sent: true, provider: 'resend' };
    } catch (err: any) {
      console.warn('[Mail/Resend Error]', err?.message || err);
      return { sent: false, provider: 'resend', error: err?.message || 'Fetch error' };
    }
  }

  // 2. Alternatif Zero-Domain: Brevo v3 HTTP API (300 email/hari gratis, bisa single-sender Gmail)
  if (env.BREVO_API_KEY && env.BREVO_API_KEY.trim()) {
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': env.BREVO_API_KEY.trim(),
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: fromName, email: fromEmail },
          to: [{ email: input.to, name: input.toName || input.to }],
          subject: input.subject,
          htmlContent: input.html,
          textContent: input.text,
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        console.warn(`[Mail/Brevo Warning] HTTP ${res.status}: ${errText.slice(0, 200)}`);
        return { sent: false, provider: 'brevo', error: `Brevo HTTP ${res.status}` };
      }

      return { sent: true, provider: 'brevo' };
    } catch (err: any) {
      console.warn('[Mail/Brevo Error]', err?.message || err);
      return { sent: false, provider: 'brevo', error: err?.message || 'Fetch error' };
    }
  }

  return { sent: false, provider: 'none' };
}

export function buildPasswordResetEmailContent(
  username: string,
  resetUrl: string
): { subject: string; html: string; text: string } {
  const safeUser = username.replace(/[<>&'"]/g, '');
  const safeUrl = resetUrl.replace(/"/g, '%22');

  return {
    subject: '[Firenalytics] Tautan Pemulihan Kata Sandi Akun Anda',
    text: `Halo @${safeUser},\n\nKami menerima permintaan untuk mengatur ulang kata sandi akun Firenalytics Anda.\nBuka tautan berikut (berlaku 15 menit, hanya dapat digunakan 1 kali):\n\n${resetUrl}\n\nJika Anda tidak merasa mengajukan permintaan ini, abaikan email ini.`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #18181b; border: 1px solid #e4e4e7; border-radius: 12px;">
        <h2 style="margin: 0 0 12px; font-size: 18px; color: #09090b;">Pemulihan Kata Sandi Firenalytics</h2>
        <p style="font-size: 14px; line-height: 1.6; color: #3f3f46;">
          Halo <strong>@${safeUser}</strong>, kami menerima permintaan untuk mengatur ulang kata sandi akun Anda.
        </p>
        <p style="margin: 20px 0;">
          <a href="${safeUrl}" style="display: inline-block; background-color: #18181b; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 600; padding: 12px 20px; border-radius: 8px;">
            Atur Ulang Kata Sandi
          </a>
        </p>
        <p style="font-size: 12px; line-height: 1.5; color: #71717a;">
          Tautan ini hanya berlaku selama <strong>15 menit</strong> dan otomatis hangus setelah digunakan.
          Jika Anda tidak mengajukan permohonan ini, abaikan email ini.
        </p>
      </div>
    `,
  };
}
