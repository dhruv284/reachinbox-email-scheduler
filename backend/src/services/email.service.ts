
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
    host: sender.smtpHost,
    port: sender.smtpPort,
    secure: sender.smtpPort === 465,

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
