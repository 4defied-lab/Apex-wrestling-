import nodemailer from 'nodemailer';

export interface Mailer {
  sendVerification(to: string, code: string): Promise<void>;
}

/** SMTP when SMTP_HOST is set. Otherwise the code is printed for local testing. */
export function createMailer(): Mailer {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) {
    return {
      async sendVerification(to, code) {
        console.log(`RINGLOX verification code for ${to}: ${code}`);
      },
    };
  }
  const port = Number(process.env.SMTP_PORT ?? 587);
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS ?? '';
  const from = process.env.MAIL_FROM?.trim() || user || 'RINGLOX <noreply@localhost>';
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: user ? { user, pass } : undefined,
  });
  return {
    async sendVerification(to, code) {
      await transport.sendMail({
        from,
        to,
        subject: 'Your RINGLOX code',
        text: [
          'RINGLOX',
          '',
          `Your verification code is ${code}.`,
          'It expires in 10 minutes.',
          '',
          'If you did not ask for this, you can ignore this email.',
        ].join('\n'),
      });
    },
  };
}
