import { Queue } from "bullmq";
import connection from "../config/redis";

export interface EmailJobData {
  emailId: string;
}

export const emailQueue = new Queue<EmailJobData>(
  "email-queue",
  {
    connection,

    defaultJobOptions: {
      attempts: 5,

      backoff: {
        type: "exponential",
        delay: 2000,
      },

      removeOnComplete: {
        age: 86400,
        count: 1000,
      },

      removeOnFail: {
        age: 604800,
        count: 5000,
      },
    },
  }
);

export async function scheduleEmail(
  emailId: string,
  scheduledAt: Date
) {
  const delay = Math.max(
    0,
    scheduledAt.getTime() - Date.now()
  );

  const job = await emailQueue.add(
    "send-email",
    { emailId },
    {
      jobId: `email-${emailId}`,
      delay,
    }
  );

  console.log(
    `Email ${emailId} scheduled. Job ID: ${job.id}`
  );

  return job;
}