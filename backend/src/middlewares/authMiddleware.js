import { authenticate } from "../services/authService.js";
import { permit } from "../utils/apiUtils.js";

export const auth =
  (allowPasswordChange = false, optional = false) =>
  async (req, res, next) => {
    if (!optional || req.headers.authorization)
      req.actor = await authenticate(req.headers.authorization, allowPasswordChange);
    next();
  };

export function rateLimit(limit, windowMs) {
  const counters = new Map();
  return (req, res, next) => {
    const now = Date.now();
    if (counters.size >= 10000)
      for (const [key, bucket] of counters) {
        if (bucket.until <= now) counters.delete(key);
      }
    let bucket = counters.get(req.ip);
    if (!bucket || bucket.until <= now) {
      bucket = { count: 0, until: now + windowMs };
      if (counters.size < 10000) counters.set(req.ip, bucket);
      else return res.status(429).json({ error: { code: "RATE_LIMIT", message: "Vui lòng thử lại sau" } });
    }
    if (++bucket.count > limit) {
      return res
        .set("Retry-After", String(Math.ceil((bucket.until - now) / 1000)))
        .status(429)
        .json({ error: { code: "RATE_LIMIT", message: "Vui lòng thử lại sau" } });
    }
    next();
  };
}

export function requireAdmin(req, res, next) {
  permit(req.actor, "admin");
  next();
}
