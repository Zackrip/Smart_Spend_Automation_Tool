import express from "express";
import verifyToken from "../middlewares/auth.middleware.js";
import {
  createTransactionSchema,
  updateTransactionSchema,
  listQuerySchema,
  validate,
  validateQuery,
} from "../validators/transactionValidation.validator.js";
import transactionController from "../controllers/transaction.controller.js";

const router = express.Router();

// Get all transactions with optional filters
router.get(
  "/",
  verifyToken,
  validateQuery(listQuerySchema),
  transactionController.getTransactions,
);

// Get a single transaction by ID
router.get(
  "/:id",
  verifyToken,
  validateQuery(listQuerySchema),
  transactionController.getTransactionById,
);

// Update a transaction
router.patch(
  "/:id",
  verifyToken,
  validate(updateTransactionSchema),
  transactionController.updateTransaction,
);

// Create a new transaction
router.post(
  "/",
  verifyToken,
  validate(createTransactionSchema),
  transactionController.createTransaction,
);

// Delete a transaction
router.delete("/:id", verifyToken, transactionController.deleteTransaction);
export default router;
