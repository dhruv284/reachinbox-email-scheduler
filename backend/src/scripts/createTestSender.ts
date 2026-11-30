
import dotenv from "dotenv";
import nodemailer from "nodemailer";
import prisma from "../config/database";

dotenv.config();

async function main() {
  const userEmail =
    process.env.DEV_USER_EMAIL || "developer@example.com";

  const user = await prisma.user.upsert({
    where: { email: userEmail },
    update: {},
    create: {
      email: userEmail,
      name: "ReachInbox Developer",
    },
  });

  const account = await nodemailer.createTestAccount();

  const sender = await prisma.sender.upsert({
    where: {
      userId_email: {
        userId: user.id,
        email: account.user,
      },
    },
    update: {
      smtpHost: account.smtp.host,
      smtpPort: account.smtp.port,
      smtpUser: account.user,
      smtpPassword: account.pass,
    },
    create: {
      userId: user.id,
      name: "ReachInbox Test Sender",
      email: account.user,
      smtpHost: account.smtp.host,
      smtpPort: account.smtp.port,
      smtpUser: account.user,
      smtpPassword: account.pass,
      hourlyLimit: 100,
      minDelaySeconds: 2,
    },
  });

  console.log("\nEthereal account configured successfully");
  console.log("User ID:", user.id);
  console.log("Sender ID:", sender.id);
  console.log("Sender email:", sender.email);
  console.log("SMTP host:", account.smtp.host);
  console.log("SMTP port:", account.smtp.port);

  console.log("\nSave these credentials securely:");
  console.log("SMTP username:", account.user);
  console.log("SMTP password:", account.pass);
}

main()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
  });
