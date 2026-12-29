import nodemailer from "nodemailer";
import { config } from "../config";
import { MailTemplate } from "../emails/templates";

export async function sendMail(to: string, template: MailTemplate) {
  if (!config.smtp.host) {
    if (config.isProd) console.info("[poçt] SMTP is not configured; mail was not sent.");
    else console.info("[poçt] Local delivery disabled");
    return { delivered: false, logged: true };
  }

  const transport = nodemailer.createTransport({
    connectionTimeout: 8000, socketTimeout: 12000,
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  });

  const result = await transport.sendMail({
    from: config.smtp.from,
    to,
    subject: template.subject,
    text: template.text,
    html: template.html,
  });
  if (!result.accepted.length) throw new Error("SMTP delivery rejected");
  return { delivered: true, logged: false };
}
