
import prisma from "../config/database";
import { emailQueue } from "../queues/email.queue";
import { indexEmailById } from "./search.service";

export async function scheduleExistingEmail(emailId: string) {
  const email = await prisma.email.findUnique({
    where: { id: emailId },
  });

  if (!email || email.status !== "SCHEDULED") {
    throw new Error("Scheduled email not found");
  }

  const jobId = `email-${email.id}`;

  let job = await emailQueue.getJob(jobId);

  if (!job) {
    const delay = Math.max(
      0,
      email.scheduledAt.getTime() - Date.now()
    );

    job = await emailQueue.add(
      "send-email",
      { emailId: email.id },
      {
        jobId,
        delay,
      }
    );
  }

  await prisma.email.update({
    where: { id: emailId },
    data: {
      bullJobId: String(job.id),
    },
  });
  

// After updating bullJobId:
    void indexEmailById(email.id);

  return job;
}


export async function recoverScheduledEmails() {
  console.log("Starting scheduled email recovery...");

  const emails = await prisma.email.findMany({
    where: {
      status: "SCHEDULED",
    },
    select: {
      id: true,
      bullJobId: true,
    },
  });

  let recovered = 0;
  let alreadyPresent = 0;

  for (const email of emails) {
    const job = await emailQueue.getJob(
      `email-${email.id}`
    );

    if (job) {
      alreadyPresent++;
      continue;
    }

    await scheduleExistingEmail(email.id);
    recovered++;
  }

  console.log("Email recovery completed:", {
    total: emails.length,
    recovered,
    alreadyPresent,
  });
}