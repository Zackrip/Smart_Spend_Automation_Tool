import Account from "../models/account.model.js";

// All single-account operations enforce ownership in the database query.
const owned = (req) => ({ id: req.params.id, userId: req.user.id });
const missing = (res) =>
  res.status(404).json({ success: false, message: "Account not found" });

const createAccount = async (req, res) => {
  const { accountName, accountType, institutionName } = req.body;
  const account = await Account.create({
    userId: req.user.id,
    accountName,
    accountType,
    institutionName,
  });

  return res.status(201).json({ success: true, data: account });
};

const getAccounts = async (req, res) => {
  const accounts = await Account.findAll({
    where: { userId: req.user.id, isActive: true },
    order: [
      ["accountName", "ASC"],
      ["id", "ASC"],
    ],
  });
  return res.json({ success: true, count: accounts.length, data: accounts });
};

const getAccountById = async (req, res) => {
  // Archived accounts remain accessible to the owner for historical records.
  const account = await Account.findOne({ where: owned(req) });
  if (!account) return missing(res);
  return res.json({ success: true, data: account });
};

const updateAccount = async (req, res) => {
  // PostgreSQL RETURNING gives us the updated row in the same query.
  const [count, rows] = await Account.update(req.body, {
    fields: ["accountName", "accountType", "institutionName"],
    where: { ...owned(req), isActive: true },
    returning: true,
  });
  if (!count) return missing(res);
  return res.status(200).json({
    success: true,
    message: "Account updated successfully",
    data: rows[0],
  });
};

const deactivateAccount = async (req, res) => {
  const [count] = await Account.update(
    { isActive: false },
    { where: { ...owned(req), isActive: true } },
  );
  if (!count) return missing(res);
  return res.json({ success: true, message: "Account deactivated" });
};

const reactivateAccount = async (req, res) => {
  const [count, rows] = await Account.update(
    { isActive: true },
    {
      where: {
        ...owned(req),
        isActive: false,
      },
      returning: true,
    },
  );

  if (!count) return missing(res);

  return res.status(200).json({
    success: true,
    message: "Account reactivated successfully",
    data: rows[0],
  });
};

export default {
  createAccount,
  getAccounts,
  getAccountById,
  updateAccount,
  deactivateAccount,
  reactivateAccount,
};
