import { Router } from "express";
import {
  connectSlack,
  disconnectSlackHandler,
  slackCallback,
  slackStatus,
} from "../controllers/slack.controller";

const router = Router();

router.get("/connect", connectSlack);
router.get("/callback", slackCallback);
router.get("/status", slackStatus);
router.post("/disconnect", disconnectSlackHandler);

export default router;