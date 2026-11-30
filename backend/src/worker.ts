import worker from "./workers/email.worker";
import connection from "./config/redis";
import prisma from "./config/database";

async function shutdown() {
  console.log("Shutting down email worker...");

  await worker.close();
  await connection.quit();
  await prisma.$disconnect();

  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);