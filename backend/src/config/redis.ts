import IORedis from "ioredis";

const redisUrl = process.env.REDIS_URL;

const connection = redisUrl
  ? new IORedis(redisUrl, {
      maxRetriesPerRequest: null,
      ...(redisUrl.startsWith("rediss://") ? { tls: { rejectUnauthorized: false } } : {}),
    })
  : new IORedis({
      host: process.env.REDIS_HOST || "127.0.0.1",
      port: Number(process.env.REDIS_PORT) || 6379,
      maxRetriesPerRequest: null,
    });

connection.on("connect", () => console.log("Redis connected successfully"));
connection.on("error", (err) => console.error("Redis connection error:", err));

export default connection;