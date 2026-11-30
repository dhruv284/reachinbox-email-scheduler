import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "reachinbox_super_secret_jwt_key_2026";

export interface AuthPayload {
  id: string;
  email: string;
  name?: string | null;
  avatar?: string | null;
}

export function signUserToken(payload: AuthPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const token =
    req.cookies?.token ||
    (req.headers.authorization?.startsWith("Bearer ")
      ? req.headers.authorization.slice(7)
      : undefined);

  if (token) {
    try {
      (req as any).user = jwt.verify(token, JWT_SECRET) as AuthPayload;
    } catch {
      // Ignore expired/invalid token for optional routes
    }
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  optionalAuth(req, res, () => {
    if (!(req as any).user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }
    next();
  });
}