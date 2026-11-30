import nodemailer from "nodemailer";
import type { Sender } from "@prisma/client";

export async function sendEmail(
  sender: Sender,
  to: string,
  subject: string,
  body: string
) {
  // Use Resend HTTP API in production (bypasses Render's outbound SMTP port block)
  if (process.env.RESEND_API_KEY) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `${sender.name} <${process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev"}>`,
        to: [to],
        subject,
        text: body,
        html: `<p>${body.replace(/\n/g, "<br/>")}</p>`,
      }),
    });

    const data = (await response.json()) as { id?: string; message?: string };

    if (!response.ok || !data.id) {
      throw new Error(data.message || `Resend API error (${response.status})`);
    }

    return {
      messageId: data.id,
      previewUrl: `https://resend.com/emails/${data.id}`,
    };
  }

  // Local / Ethereal SMTP fallback
  if (
    !sender.smtpHost ||
    !sender.smtpPort ||
    !sender.smtpUser ||
    !sender.smtpPassword
  ) {
    throw new Error("SMTP credentials are missing");
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || sender.smtpHost || "smtp.ethereal.email",
    port: Number(process.env.SMTP_PORT) || sender.smtpPort || 587,
    secure: Number(process.env.SMTP_PORT || sender.smtpPort) === 465,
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
    previewUrl: nodemailer.getTestMessageUrl(info) || null,
  };
}