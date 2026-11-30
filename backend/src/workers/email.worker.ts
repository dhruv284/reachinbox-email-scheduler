
import { Worker, Job, DelayedError } from "bullmq";

import connection from "../config/redis";
import prisma from "../config/database";
import { EmailJobData } from "../queues/email.queue";
import { sendEmail } from "../services/email.service";
import { reserveEmailSlot } from "../services/rateLimiter.service";

const concurrency = Number(
  process.env.WORKER_CONCURRENCY || 5
);

const worker = new Worker<EmailJobData>(
  "email-queue",

  async (job: Job<EmailJobData>, token?: string) => {
    const { emailId } = job.data;
    console.log(
        `Processing job: ${job.id} | Email: ${emailId}`
    );
    const email = await prisma.email.findUnique({
      where: { id: emailId },
      include: { sender: true },
    });

    if (!email) {
      throw new Error(`Email ${emailId} not found`);
    }

    if (
      email.status === "SENT" ||
      email.status === "CANCELLED" ||
      email.status === "FAILED"
    ) {
      return;
    }

    // Each retry receives a new reservation.
    // A delayed job reuses the same reservation.
    const attemptId = `${job.id}:${job.attemptsMade}`;

    const reservedTime = await reserveEmailSlot(
      email.senderId,
      attemptId,
      email.sender.hourlyLimit,
      email.sender.minDelaySeconds
    );
    console.log({
        emailId,
        reservedTime: new Date(reservedTime).toISOString(),
        currentTime: new Date().toISOString(),
    });

    // If the reserved slot is in the future,
    // move the active job back into the delayed state.
    if (reservedTime > Date.now()) {
      if (!token) {
        throw new Error("BullMQ job lock token missing");
      }

      console.log(
        `Email ${emailId} rescheduled to ${new Date(reservedTime).toISOString()}`
      );

      await job.moveToDelayed(reservedTime, token);

      throw new DelayedError();
    }

    // Claim the email in PostgreSQL.
    const claimed = await prisma.email.updateMany({
        where: {
            id: emailId,
            OR: [
            { status: "SCHEDULED" },
            {
                status: "PROCESSING",
                processingJobId: String(job.id),
            },
            ],
        },
        data: {
            status: "PROCESSING",
            processingJobId: String(job.id),
            processingStartedAt: new Date(),
            lastAttemptAt: new Date(),
            attempts: { increment: 1 },
        },
        });

    if (claimed.count === 0) {
      return;
    }

    try {
      const result = await sendEmail(
        email.sender,
        email.toEmail,
        email.subject,
        email.body
      );

      await prisma.email.update({
        where: { id: emailId },
        data: {
            status: "SENT",
            sentAt: new Date(),
            error: null,
            processingJobId: null,
            processingStartedAt: null,
        },
        });

      console.log(`Email sent: ${emailId}`);
      console.log("Message ID:", result.messageId);
      console.log("Ethereal Preview:", result.previewUrl);

    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unknown email sending error";

      const finalAttempt =
        job.attemptsMade + 1 >= (job.opts.attempts ?? 1);

      await prisma.email.update({
        where: { id: emailId },
        data: {
            status: finalAttempt ? "FAILED" : "SCHEDULED",
            error: message,
            processingJobId: null,
            processingStartedAt: null,
        },
        });

      throw error;
    }
  },

  {
    connection,
    concurrency,
    // Check for stalled jobs every 30 seconds.
    stalledInterval: 30000,

    // Allow one automatic stalled-job recovery.
    maxStalledCount: 1,
  }
);

worker.on("completed", (job) => {
  console.log(`Job completed: ${job.id}`);
});

worker.on("failed", async (job, error) => {
  console.error(`Job failed: ${job?.id}`, error.message);

  if (!job) return;

  if (job.attemptsMade >= (job.opts.attempts ?? 1)) {
    await prisma.email.updateMany({
      where: {
        id: job.data.emailId,
        status: "PROCESSING",
        processingJobId: String(job.id),
      },
      data: {
        status: "FAILED",
        error: error.message,
        processingJobId: null,
      },
    });
  }
});

worker.on("error", (error) => {
  console.error("Worker error:", error);
});

console.log(
  `Email worker started with concurrency ${concurrency}`
);

export default worker;
