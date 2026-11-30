import dotenv from "dotenv";
dotenv.config();

import app from "./app";
import prisma from "./config/database";
import connection from "./config/redis";
import { recoverScheduledEmails } from "./services/scheduler.service";
import { syncAllEmailsToElasticsearch } from "./services/search.service";

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  try {
    await prisma.$connect();
    await connection.ping();

    await recoverScheduledEmails();
    await syncAllEmailsToElasticsearch();
    await recoverScheduledEmails();
    await syncAllEmailsToElasticsearch();

    if (process.env.RUN_WORKER_IN_PROCESS === "true") {
      await import("./workers/email.worker");
    }

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log(`Bull Board dashboard: http://localhost:${PORT}/admin/queues`);
    });
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log(`Bull Board dashboard: http://localhost:${PORT}/admin/queues`);
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
}

startServer();