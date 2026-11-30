import connection from "../config/redis";
import { notifyRateLimitHit } from "./slack.service";

const RESERVE_SLOT_SCRIPT = `
  local now = tonumber(ARGV[1])
  local hourlyLimit = tonumber(ARGV[2])
  local minDelay = tonumber(ARGV[3])
  local reservationTTL = tonumber(ARGV[4])

  local existing = redis.call("GET", KEYS[2])
  if existing then
    return { tonumber(existing), 0, 0 }
  end

  local nextSendAt = tonumber(redis.call("GET", KEYS[1]) or "0")
  local slot = math.max(now, nextSendAt)
  local initialHourStart = math.floor(slot / 3600000) * 3600000
  local hitRateLimit = 0

  while true do
    local hourStart = math.floor(slot / 3600000) * 3600000
    local hourKey = KEYS[3] .. hourStart
    local count = tonumber(redis.call("GET", hourKey) or "0")

    if count < hourlyLimit then
      redis.call("INCR", hourKey)
      redis.call("EXPIRE", hourKey, 172800)

      redis.call("SET", KEYS[1], slot + minDelay)
      redis.call("EXPIRE", KEYS[1], 172800)

      redis.call("SET", KEYS[2], slot, "EX", reservationTTL)

      return { slot, hitRateLimit, initialHourStart }
    end

    -- Current hour window is full -> mark rate limit hit & spill into next hour
    if hourStart == initialHourStart then
      hitRateLimit = 1
    end

    slot = hourStart + 3600000
    if nextSendAt > slot then
      slot = nextSendAt
    end
  end
`;

export async function reserveEmailSlot(
  senderId: string,
  attemptId: string,
  hourlyLimit: number,
  minDelaySeconds: number
): Promise<number> {
  const now = Date.now();
  const nextSendKey = `rate:sender:${senderId}:next`;
  const reservationKey = `rate:sender:${senderId}:reservation:${attemptId}`;
  const hourCounterPrefix = `rate:sender:${senderId}:hour:`;

  const result = (await connection.eval(
    RESERVE_SLOT_SCRIPT,
    3,
    nextSendKey,
    reservationKey,
    hourCounterPrefix,
    now,
    hourlyLimit,
    minDelaySeconds * 1000,
    Number(process.env.RATE_LIMIT_RESERVATION_TTL || 172800)
  )) as [number, number, number];

  const slot = Number(result[0]);
  const hitRateLimit = Number(result[1]) === 1;
  const initialHourStart = Number(result[2]);

  if (hitRateLimit) {
    // Non-blocking Slack alert when hourly cap is reached
    void notifyRateLimitHit({
      senderId,
      hourWindowStart: initialHourStart,
      nextAvailableSlot: slot,
    });
  }

  return slot;
}