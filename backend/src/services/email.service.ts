
import nodemailer from "nodemailer";
import { Sender } from "@prisma/client";

export async function sendEmail(
  sender: Sender,
  to: string,
  subject: string,
  body: string
) {
  if (
    !sender.smtpHost ||
    !sender.smtpPort ||
    !sender.smtpUser ||
    !sender.smtpPassword
  ) {
    throw new Error("SMTP credentials are missing");
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.ethereal.email",
    port: Number(process.env.SMTP_PORT) || 2525,
    secure: false, // true only for 465

    auth: {
        user: sender.smtpUser,
        pass: sender.smtpPassword,
    },

    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000,
    });

  const info = await transporter.sendMail({
    from: `"${sender.name}" <${sender.email}>`,
    to,
    subject,
    text: body,
  });

  return {
    messageId: info.messageId,
    previewUrl: nodemailer.getTestMessageUrl(info),
  };
}
