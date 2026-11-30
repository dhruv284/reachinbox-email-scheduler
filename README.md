# ReachInbox — Full-Stack Distributed Email Job Scheduler

A production-grade, persistent email scheduling service and dashboard built with **TypeScript**, **Express.js**, **BullMQ**, **Redis**, **PostgreSQL (Prisma)**, **Elasticsearch**, **Ethereal SMTP**, **Google OAuth**, **Slack OAuth**, and **React + Tailwind CSS**.

---

## Live Deployment & Links
* **Frontend Dashboard (Vercel):** `https://reachinbox-email-scheduler-peach-one.vercel.app/?slack=connected`
* **Backend API (Render):** `https://reachinbox-email-scheduler-wrcj.onrender.com`
* **Live BullMQ Queue Dashboard:** `https://reachinbox-email-scheduler-wrcj.onrender.com/admin/queues`
* 

---

## Architecture Overview

```text
┌───────────────────┐      REST / OAuth       ┌──────────────────────────┐
│  React Dashboard  │ ◄─────────────────────► │   Express API Server     │
│  (Vite + Tailwind)│                         │   + Bull Board UI        │
└───────────────────┘                         └─────┬──────────┬─────────┘
                                                    │          │
                      ┌─────────────────────────────┘          │
                      ▼                                        ▼
        ┌──────────────────────────┐             ┌──────────────────────────┐
        │   PostgreSQL + Prisma    │             │     Redis + BullMQ       │
        │ (Source of Truth & Audit)│             │ (Delayed Jobs & Counters)│
        └─────────────▲────────────┘             └─────────────┬────────────┘
                      │                                        │
                      │       ┌────────────────────────┐       │
                      └───────┤  BullMQ Email Worker   │◄──────┘
                              │ (Atomic Lua Limiter)   │
                              └───┬────────┬───────┬───┘
                                  │        │       │
                    ┌─────────────┘        │       └─────────────┐
                    ▼                      ▼                     ▼
          ┌──────────────────┐   ┌──────────────────┐  ┌──────────────────┐
          │  Ethereal SMTP   │   │  Elasticsearch   │  │ Slack Webhooks / │
          │ (Email Delivery) │   │ (Full-Text Search│  │   chat.postMsg   │
          └──────────────────┘   └──────────────────┘  └──────────────────┘
```

### 1. How Scheduling Works (Zero Cron Jobs)
* **No Cron Jobs:** Neither OS-level `crontab` nor Node cron libraries (`node-cron`, `agenda`) are used anywhere in the system.
* **BullMQ Delayed Jobs:** Single (`POST /api/emails/schedule`) and bulk (`POST /api/emails/bulk-schedule`) requests persist records in PostgreSQL inside an atomic transaction and enqueue delayed jobs into BullMQ (`email-queue`) with `delay = Math.max(0, scheduledAt - Date.now())` and deterministic job IDs (`email-${email.id}`).
* **End-to-End Idempotency:** Each email enforces a unique `idempotencyKey` (`${batchKey}:${recipient}`) in PostgreSQL alongside deterministic BullMQ `jobId`s so duplicate requests or retries never send an email more than once.

### 2. Persistence & Restart Recovery
* **Durable Storage:** Redis runs with Append-Only File (`--appendonly yes`) persistence enabled, and PostgreSQL stores all email states, sender configurations, and delivery audit timestamps (`attempts`, `processingStartedAt`, `lastAttemptAt`, `sentAt`).
* **Startup Reconciliation (`recoverScheduledEmails`):** On server boot, the backend queries PostgreSQL for all `SCHEDULED` emails and checks Redis (`emailQueue.getJob('email-' + id)`). Existing delayed jobs in Redis are preserved without duplication; any missing jobs are automatically re-queued with their remaining delay.
* **Atomic Worker Claiming:** Before transmitting via SMTP, the worker executes a conditional `updateMany` transition (`SCHEDULED → PROCESSING` tagged with `processingJobId`) to prevent concurrent workers from double-sending.

### 3. Concurrency, Minimum Delay & Hourly Rate Limiting
* **Worker Concurrency:** Configurable via `WORKER_CONCURRENCY` (default `5`), enabling parallel job processing safely across multiple worker instances.
* **Atomic Redis Lua Rate Limiter (`reserveEmailSlot`):** Every worker attempt executes an atomic Redis Lua script (`EVAL`) keyed per sender (`rate:sender:${senderId}:next`, `rate:sender:${senderId}:hour:${hourStart}`, and `rate:sender:${senderId}:reservation:${attemptId}`):
  1. **Minimum Delay Between Sends:** Enforces `minDelaySeconds` (default `2s`, configurable per sender and in the Compose modal) by advancing `nextSendAt = slot + minDelay` atomically.
  2. **Per-Sender Hourly Window Cap:** Enforces `hourlyLimit` (configurable via `MAX_EMAILS_PER_HOUR_PER_SENDER` and per campaign in the UI).
  3. **Order-Preserving Spillover (No Drops/Failures):** When a sender's current hourly window reaches capacity, the Lua script advances the reserved slot to the next available hourly window (`hourStart + 3600000`) and the worker calls `job.moveToDelayed(reservedTime, token)` + `throw new DelayedError()`, rescheduling overflow jobs into the next hour without dropping or failing them.
  4. **Retry-Safe Slot Reservations:** Each attempt caches its reserved timestamp under `reservation:${attemptId}` so delayed jobs reuse their exact slot without double-counting hourly limits.

### 4. Live Slack Alerts on Rate-Limit Hit
* Users authorize a real Slack workspace and channel via OAuth 2.0 (`/api/slack/connect` → `/api/slack/callback`), storing the access token and webhook URL per user in PostgreSQL.
* The moment a sender overflows its current hourly window, the worker sends a non-blocking alert to the connected Slack channel.
* Alerts are deduplicated per sender per hour window in Redis (`SET ... NX EX 7200`) so 1,000+ bulk emails produce one clean alert per saturated hour instead of spamming Slack.
* Disconnecting or not connecting Slack skips notifications cleanly without affecting email scheduling or delivery.

### 5. Elasticsearch Search & Live Bull Board
* **Elasticsearch (`reachinbox-emails`):** Emails are indexed upon creation and updated upon `SENT` or `FAILED` transitions, with full startup reconciliation (`syncAllEmailsToElasticsearch`). Supports fuzzy multi-field search (`subject`, `toEmail`, `body`, `senderEmail`) via `GET /api/emails/search`.
* **Bull Board:** Mounted at `/admin/queues` for real-time visibility into `Delayed`, `Active`, `Completed`, and `Failed` BullMQ jobs.

---

## Feature Checklist

### Backend
* [x] Express + TypeScript REST API (`POST /api/emails/schedule`, `POST /api/emails/bulk-schedule`, `GET /api/emails`, `GET /api/emails/search`)
* [x] PostgreSQL + Prisma ORM schema (`User`, `Sender`, `Email`, `SlackIntegration`)
* [x] BullMQ + Redis persistent delayed scheduler (no cron) & restart recovery
* [x] Configurable worker concurrency (`WORKER_CONCURRENCY`)
* [x] Minimum delay between sends (`minDelaySeconds`, default `2s`)
* [x] Redis Lua atomic per-sender hourly rate limiting with next-hour spillover
* [x] Real Slack OAuth 2.0 flow + live rate-limit notifications + disconnect/reconnect support
* [x] Ethereal Email SMTP delivery with automatic sender provisioning on first login
* [x] Elasticsearch indexing & fuzzy search
* [x] Live Bull Board dashboard at `/admin/queues`

### Frontend
* [x] Real Google OAuth login, user profile header (avatar, name, email), and logout
* [x] Connect / Disconnect Slack status pill in the top header
* [x] Scheduled Emails & Sent Emails tabs with loading and empty states
* [x] Real-time Elasticsearch search bar
* [x] Compose New Email modal with CSV/TXT lead upload, automatic email detection/count, custom start time, delay between emails, and hourly limit controls

---

## Setup & Local Development

### Prerequisites
* Node.js `v20+`
* Docker & Docker Compose
* Google Cloud OAuth 2.0 Credentials (`Client ID` & `Client Secret`)
* Slack App OAuth Credentials (`Client ID` & `Client Secret` with `incoming-webhook` and `chat:write` scopes)

### 1. Start Infrastructure (PostgreSQL, Redis, Elasticsearch)
```bash
docker compose up -d
```

### 2. Configure & Run Backend
```bash
cd backend
npm install
```

Create `backend/.env`:
```env
PORT=5000
DATABASE_URL="postgresql://reachinbox:reachinbox_dev@localhost:5432/reachinbox?schema=public"
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
ELASTICSEARCH_URL=http://localhost:9200

FRONTEND_URL=http://localhost:3000
JWT_SECRET=change_this_to_a_strong_secret

# Rate Limiting & Concurrency
WORKER_CONCURRENCY=5
MIN_DELAY_SECONDS=2
MAX_EMAILS_PER_HOUR_PER_SENDER=50
RATE_LIMIT_RESERVATION_TTL=172800

# Google OAuth
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
GOOGLE_REDIRECT_URI=http://localhost:5000/api/auth/google/callback

# Slack OAuth
SLACK_CLIENT_ID=your_slack_client_id
SLACK_CLIENT_SECRET=your_slack_client_secret
SLACK_REDIRECT_URI=http://localhost:5000/api/slack/callback
```

Apply Prisma migrations and run both the API server and BullMQ worker in separate terminals:
```bash
npx prisma migrate dev

# Terminal 1: API Server + Bull Board
npm run dev

# Terminal 2: BullMQ Email Worker
npm run worker
```

### 3. Configure & Run Frontend
```bash
cd frontend
npm install
```

Create `frontend/.env`:
```env
VITE_API_URL=http://localhost:5000
```

Start the frontend:
```bash
npm run dev
```

### 4. Ethereal Email Setup
No manual Ethereal credentials are required—on first Google OAuth login, `/api/auth/google/callback` automatically calls `nodemailer.createTestAccount()` to provision an Ethereal SMTP sender in PostgreSQL. Every sent email logs its live **Ethereal Preview URL** in the worker console.

---

## Trade-offs & Assumptions
1. **Eager Slot Reservation vs. Polling:** Reserving the exact send timestamp in Redis via an atomic Lua script and moving the BullMQ job directly to that timestamp (`moveToDelayed`) eliminates busy-polling under high load (1,000+ emails) while preserving FIFO send order across hourly windows.
2. **Asynchronous Search & Slack Webhooks:** Elasticsearch indexing and Slack alerts execute outside the critical SMTP transaction so transient third-party network latency never fails or duplicates an email send.
3. **Production Single-Container Worker Option:** Setting `RUN_WORKER_IN_PROCESS=true` allows running the BullMQ worker inside the Express server container on cloud platforms (Render), while keeping them decoupled into separate processes locally.
