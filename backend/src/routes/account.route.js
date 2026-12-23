import { Router } from "express";
import controller from "../controllers/account.controller.js";
import {
  validateId,
  validateBody,
  createAccountSchema,
  updateAccountSchema,
} from "../validators/accountValidation.validator.js";

const router = Router();

// Mount after the application's JWT middleware.
router.use((req, res, next) => {
  if (!req.user?.id)
    return res.status(401).json({ success: false, message: "Login required" });
  next();
});

const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

router.get("/", handle(controller.getAccounts));
router.post(
  "/",
  validateBody(createAccountSchema),
  handle(controller.createAccount),
);
router.get("/:id", validateId, handle(controller.getAccountById));
router.patch(
  "/:id",
  validateId,
  validateBody(updateAccountSchema),
  handle(controller.updateAccount),
);
router.delete("/:id", validateId, handle(controller.deactivateAccount));
router.post(
  "/:id/reactivate",
  validateId,
  handle(controller.reactivateAccount),
);

router.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.name === "SequelizeUniqueConstraintError") {
    return res
      .status(409)
      .json({ success: false, message: "Account already exists" });
  }
  console.error("Account request failed:", err.message);
  console.error("Database error:", err.original?.message);
  console.error("SQL Query:", err.sql);
  return res
    .status(500)
    .json({ success: false, message: "Could not process account request" });
});

export default router;
