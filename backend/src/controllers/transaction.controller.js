import { Op } from "sequelize";
import Transaction from "../models/transaction.model.js";
import Category from "../models/category.model.js";
import Account from "../models/account.model.js";
import transactionHelper from "../utils/transaction.helper.js";

const transactions = await Transaction.findAll({
    include: [
        {
            model: Category,
            attributes: ["id", "name", "icon", "type"],
        },
    ],
});

const getTransactions = async (req, res) => {
  try {
    // 1. Get validated query parameters
    const q = req.validatedQuery;

    // 2. Build Sequelize WHERE conditions
    const filter = transactionHelper.buildFilter(req.user.id, q);

    // 3. Allow only approved columns for sorting
    const sortColumns = {
      transactionDate: "transactionDate",
      amount: "amount",
      merchant: "merchant",
      createdAt: "createdAt",
    };

    const sortColumn = sortColumns[q.sortBy] || "transactionDate";
    const sortDirection = q.order === "asc" ? "ASC" : "DESC";

    // 4. Run all three database queries concurrently
    const [items, total, totals] = await Promise.all([
      // Fetch the current page of transactions
      Transaction.findAll({
        where: filter,
        order: [
          [sortColumn, sortDirection],
          ["id", "DESC"],
        ],
        offset: (q.page - 1) * q.limit,
        limit: q.limit,
        include: [
          {
            model: Category,
            as: "category",
            attributes: ["id", "name", "icon", "type"],
            required: false,
          },
        ],
      }),

      // Count every transaction matching the filters
      Transaction.count({
        where: filter,
      }),

      // Calculate income and expense totals for all matching transactions
      Transaction.findAll({
        attributes: ["transactionType", [fn("SUM", col("amount")), "total"]],
        where: filter,
        group: ["transactionType"],
        raw: true,
      }),
    ]);

    // 5. Convert grouped totals into numbers
    const sumOf = (type) =>
      Number(totals.find((item) => item.transactionType === type)?.total || 0);

    const totalIncome = sumOf("income");
    const totalExpense = sumOf("expense");

    // 6. Send the response
    return res.status(200).json({
      success: true,
      data: items,
      pagination: {
        page: q.page,
        limit: q.limit,
        total,
        totalPages: Math.ceil(total / q.limit),
      },
      summary: {
        totalIncome,
        totalExpense,
        net: totalIncome - totalExpense,
      },
    });
  } catch (err) {
    console.error("Get transactions error:", err);

    return res.status(500).json({
      success: false,
      message: "Could not fetch transactions",
    });
  }
};

const createTransaction = async (req, res) => {
  try {
    const { categoryId, transactionType, ...transactionData } = req.body;

    // 1. Validate that the account belongs to the authenticated user
    console.log("Account ID from Postman:", req.body.accountId);
    console.log("Authenticated User ID:", req.user.id);
    const account = await Account.findOne({
      where: { id: req.body.accountId, userId: req.user.id, isActive: true },
    });
    if (!account) {
      return res.status(400).json({
        success: false,
        message: "Invalid or inactive account",
      });
    }

    // 2. Validate category ownership and transaction type
    const categoryError = await transactionHelper.checkCategory(
      req.user.id,
      categoryId,
      transactionType,
    );
    if (categoryError) {
      return res.status(400).json({
        success: false,
        message: categoryError,
      });
    }

    // 3. Create the transaction in PostgreSQL
    const create = await Transaction.create({
      ...transactionData,
      userId: req.user.id,
      categoryId: categoryId ?? null,
      transactionType,
      source: "manual",
    });

    // 4. Fetch the created transaction with its category
    const transaction = await Transaction.findByPk(create.id, {
      include: [
        {
          model: Category,
          as: "category",
          attributes: ["id", "name", "icon", "type"],
          required: false,
        },
      ],
    });

    // 5. Send the response
    res.status(201).json({
      success: true,
      data: transaction,
    });
  } catch (err) {
    console.error("Create transaction error:", err);

    return res.status(500).json({
      success: false,
      message: "Could not create transaction",
    });
  }
};

const getTransactionById = async (req, res) => {
  try {
    const { id } = req.params;
    const transaction = await Transaction.findOne({
      where: {
        id: req.params.id,
        userId: req.user.id,
      },
      include: [
        {
          model: Category,
          as: "category",
          attributes: ["id", "name", "icon", "type"],
          required: false,
        },
      ],
    });
    if (!transaction) {
      return res.status(404).json({
        success: false,
        message: "Transaction not found",
      });
    }

    res.json({
      success: true,
      data: transaction,
    });
  } catch (err) {
    console.error("Get transaction by ID error:", err);
    return res.status(500).json({
      success: false,
      message: "Could not fetch transaction",
    });
  }
};

const updateTransaction = async (req, res) => {
  try {
    const { id } = req.params;
    const changes = req.body;

    // 1. Validate transaction ID
    if (!/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) {
      return res.status(400).json({
        success: false,
        message: "Invalid transaction ID",
      });
    }

    // 2. Find existing transaction
    const existing = await Transaction.findOne({
      where: {
        id,
        userId: req.user.id,
      },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Transaction not found",
      });
    }

    // 3. Validate account if changed
    if (changes.accountId !== undefined) {
      const account = await Account.findOne({
        where: {
          id: changes.accountId,
          userId: req.user.id,
          isActive: true,
        },
      });

      if (!account) {
        return res.status(400).json({
          success: false,
          message: "Invalid or inactive account",
        });
      }
    }

    // 4. Determine final category and transaction type
    const categoryId =
      changes.categoryId === undefined
        ? existing.categoryId
        : changes.categoryId;

    const transactionType = changes.transactionType ?? existing.transactionType;

    // 5. Validate category
    const categoryError = await transactionHelper.checkCategory(
      req.user.id,
      categoryId,
      transactionType,
    );

    if (categoryError) {
      return res.status(400).json({
        success: false,
        message: categoryError,
      });
    }

    // 6. Update allowed fields
    const allowedFields = [
      "accountId",
      "categoryId",
      "amount",
      "transactionType",
      "paymentMethod",
      "merchant",
      "description",
      "transactionDate",
      "notes",
      "isRecurring",
    ];

    const fields = Object.keys(changes).filter((field) =>
      allowedFields.includes(field),
    );

    if (!fields.length) {
      return res.status(400).json({
        success: false,
        message: "Provide at least one field to update",
      });
    }

    await existing.update(changes, { fields });

    // 7. Fetch updated transaction with category
    const transaction = await Transaction.findOne({
      where: {
        id,
        userId: req.user.id,
      },
      include: [
        {
          model: Category,
          as: "category",
          attributes: ["id", "name", "icon", "type"],
          required: false,
        },
      ],
    });

    // 8. Send response
    return res.status(200).json({
      success: true,
      message: "Transaction updated successfully",
      data: transaction,
    });
  } catch (err) {
    console.error("Update transaction error:", err);

    return res.status(500).json({
      success: false,
      message: "Could not update transaction",
    });
  }
};

const deleteTransaction = async (req, res) => {
  try {
    const { id } = req.params;

    // 1. Delete the transaction
    const count = await Transaction.destroy({
      where: {
        id: req.params.id,
        userId: req.user.id,
      },
    });

    if (!count) {
      return res.status(404).json({
        success: false,
        message: "Transaction not found",
      });
    }

    // 2. Send response
    return res.status(200).json({
      success: true,
      message: "Transaction deleted successfully",
    });
  } catch (err) {
    console.error("Delete transaction error:", err);

    return res.status(500).json({
      success: false,
      message: "Could not delete transaction",
    });
  }
};

export default {
  getTransactions,
  createTransaction,
  getTransactionById,
  updateTransaction,
  deleteTransaction,
};
