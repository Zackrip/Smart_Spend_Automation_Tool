import { z } from "zod";
import { ACCOUNT_TYPES } from "../constants/account.constant.js";

const accountId = z.string().regex(/^[1-9]\d{0,18}$/, "Invalid account ID")
  .refine(s => s.length < 19 || s <= "9223372036854775807", "Account ID too large");

export const createAccountSchema = z.object({
   openingBalance: z.union([z.string(), z.number()]).transform(String)
    .pipe(z.string().regex(/^-?[0-9]{1,12}([.][0-9]{1,2})?$/, "Use up to 12 whole digits and 2 decimals")).optional(),
  accountName: z.string().trim().min(1).max(100),
  accountType: z.enum(ACCOUNT_TYPES),
  institutionName: z.string().trim().min(1).max(150).nullable().optional(),
}).strict();

export const updateAccountSchema = createAccountSchema.partial()
  .refine(data => Object.keys(data).length > 0, "Provide at least one field to update");

export function validateId(req, res, next) {
  if (!accountId.safeParse(req.params.id).success) {
    return res.status(400).json({ success: false, message: "Invalid account ID" });
  }
  next();
}

export const validateBody = schema => (req, res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({
      success: false, message: "Validation failed",
      errors: result.error.issues.map(issue => ({
        field: issue.path.join(".") || "body", message: issue.message,
      })),
    });
  }
  req.body = result.data;
  next();
};
