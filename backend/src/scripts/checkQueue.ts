import { emailQueue } from "../queues/email.queue";

async function main() {
  const jobs = await emailQueue.getJobs([
    "delayed",
    "waiting",
    "active",
    "completed",
    "failed",
  ]);

  for (const job of jobs) {
    console.log({
      id: job.id,
      data: job.data,
      timestamp: job.timestamp,
      delay: job.delay,
      attemptsMade: job.attemptsMade,
    });
  }

  await emailQueue.close();
}

main();