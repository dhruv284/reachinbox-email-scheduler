import express from "express";
import cors from "cors";
import emailRoutes from "./routes/email.routes";
import slackRoutes from "./routes/slack.routes";
import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { ExpressAdapter } from "@bull-board/express";
import { emailQueue } from "./queues/email.queue";
import { syncAllEmailsToElasticsearch } from "./services/search.service";
import cookieParser from "cookie-parser";
import authRoutes from "./routes/auth.routes";
import { optionalAuth } from "./middleware/auth.middleware";
import connection from "./config/redis";


// Inside app setup (before error handlers):
const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath("/admin/queues");

createBullBoard({
  queues: [new BullMQAdapter(emailQueue)],
  serverAdapter,
});


const app = express();

app.use(cors({
  origin: process.env.FRONTEND_URL || "http://localhost:3000",
  credentials: true,
}));

app.use(express.json());
app.use(cookieParser());
app.use(optionalAuth);
app.use("/api/auth", authRoutes);
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "ReachInbox API is running",
  });
});
app.get("/api/admin/reset-redis", async (_req, res) => {
  await connection.flushdb();
  res.json({ success: true, message: "Redis cleared" });
});
app.use("/admin/queues", serverAdapter.getRouter());
void syncAllEmailsToElasticsearch();
app.use("/api/emails", emailRoutes);
app.use("/api/slack", slackRoutes);
export default app;