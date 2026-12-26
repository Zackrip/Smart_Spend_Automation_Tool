import { QueryTypes } from "sequelize";
import Account from "../models/account.model.js";

const select = (sql, bind) =>
  Account.sequelize.query(sql, { bind, type: QueryTypes.SELECT });

const balances = `
  SELECT a.id, a.account_name, a.currency, a.is_active, a.opening_balance,
    COALESCE(SUM(t.amount) FILTER (WHERE t.transaction_type='income'),0.00) AS income,
    COALESCE(SUM(t.amount) FILTER (WHERE t.transaction_type='expense'),0.00) AS expense
  FROM accounts a LEFT JOIN transactions t
    ON t.account_id=a.id AND t.user_id=a.user_id AND t.transaction_date <= now()
  WHERE a.user_id=$uid AND ($aid::bigint IS NULL OR a.id=$aid)
    AND ($aid::bigint IS NOT NULL OR a.is_active)
  GROUP BY a.id`;

export function accountBalances(uid, aid = null) {
  return select(
    `WITH b AS (${balances})
    SELECT id, account_name AS "accountName", currency, is_active AS "isActive",
      opening_balance AS "openingBalance", income AS "totalIncome", expense AS "totalExpense",
      opening_balance + income - expense AS "currentBalance" FROM b ORDER BY id`,
    { uid, aid },
  );
}

export function combined(uid) {
  return select(
    `WITH b AS (${balances})
    SELECT currency, count(*)::int AS "accountCount",
      SUM(opening_balance) AS "openingBalance", SUM(income) AS "totalIncome",
      SUM(expense) AS "totalExpense", SUM(opening_balance+income-expense) AS "currentBalance"
    FROM b GROUP BY currency ORDER BY currency`,
    { uid, aid: null },
  );
}

const period = `WITH bounds AS (
  SELECT ($month::text || '-01')::date AS start
), ledger AS (
  SELECT t.*, a.account_name, t.transaction_date AT TIME ZONE 'Asia/Kolkata' AS local_time
  FROM transactions t JOIN accounts a ON a.id=t.account_id AND a.user_id=t.user_id
  WHERE t.user_id=$uid AND a.currency=$currency AND t.transaction_date<=now()
    AND t.transaction_type IN ('income','expense')
), selected AS (
  SELECT l.* FROM ledger l CROSS JOIN bounds b
  WHERE local_time >= b.start AND local_time < b.start + interval '1 month'
)`;

export function summary(params) {
  return select(
    `${period}, flow AS (
    SELECT COALESCE(SUM(amount) FILTER (WHERE transaction_type='income'),0.00) AS income,
           COALESCE(SUM(amount) FILTER (WHERE transaction_type='expense'),0.00) AS expense
    FROM selected
  ), b AS (${balances})
  SELECT income AS "totalIncome", expense AS "totalExpense", income-expense AS "netSavings",
    ROUND(100*(income-expense)/NULLIF(income,0),2) AS "savingsRate",
    (SELECT COALESCE(SUM(opening_balance+income-expense),0.00) FROM b
      WHERE currency=$currency) AS "currentBalance" FROM flow`,
    { ...params, aid: null },
  );
}

export function comparison(params) {
  return select(
    `${period}, totals AS (
    SELECT k.kind, COALESCE(SUM(l.amount) FILTER (WHERE local_time>=b.start),0.00) AS current,
      COALESCE(SUM(l.amount) FILTER (WHERE local_time<b.start),0.00) AS previous
    FROM (VALUES ('income'),('expense')) k(kind) CROSS JOIN bounds b
    LEFT JOIN ledger l ON l.transaction_type::text=k.kind
      AND local_time>=b.start-interval '1 month' AND local_time<b.start+interval '1 month'
    GROUP BY k.kind
  ) SELECT kind AS "transactionType", current, previous, current-previous AS difference,
      ROUND(100*(current-previous)/NULLIF(previous,0),2) AS "changePercent"
    FROM totals ORDER BY kind`,
    params,
  );
}

export function categories(params) {
  return select(
    `${period}
    SELECT c.id AS "categoryId", COALESCE(c.name,'Uncategorized') AS name, SUM(s.amount) AS total,
      ROUND(100*SUM(s.amount)/NULLIF(SUM(SUM(s.amount)) OVER (),0),2) AS percentage
    FROM selected s LEFT JOIN categories c ON c.id=s.category_id AND (c.user_id IS NULL OR c.user_id=$uid)
    WHERE s.transaction_type='expense' GROUP BY c.id,c.name ORDER BY total DESC, c.id`,
    params,
  );
}

export function merchants(params) {
  return select(
    `${period}
    SELECT lower(trim(merchant)) AS merchant, COUNT(*)::int AS visits, SUM(amount) AS total
    FROM selected WHERE transaction_type='expense' AND NULLIF(trim(merchant),'') IS NOT NULL
    GROUP BY 1 ORDER BY total DESC, visits DESC, merchant`,
    params,
  );
}

export function trends(params) {
  // Day/week cover the selected month. Month covers the year. Year covers five years.
  return select(
    `${period}, span AS (
    SELECT CASE $unit WHEN 'year' THEN date_trunc('year',start::timestamp)-interval '4 years'
       WHEN 'month' THEN date_trunc('year',start::timestamp) ELSE start::timestamp END AS lo,
      CASE WHEN $unit IN ('month','year') THEN date_trunc('year',start::timestamp)+interval '1 year'
       ELSE start+interval '1 month' END AS hi FROM bounds
  ), buckets AS (
    SELECT generate_series(date_trunc($unit,lo), hi-interval '1 microsecond',
      ('1 '||$unit)::interval) AS bucket FROM span
  ), sums AS (
    SELECT date_trunc($unit,local_time) AS bucket,
      SUM(amount) FILTER (WHERE transaction_type='income') AS income,
      SUM(amount) FILTER (WHERE transaction_type='expense') AS expense
    FROM ledger CROSS JOIN span WHERE local_time>=lo AND local_time<hi GROUP BY 1
  ) SELECT to_char(bucket,'YYYY-MM-DD') AS "periodStart",
      COALESCE(income,0.00) AS income, COALESCE(expense,0.00) AS expense
    FROM buckets LEFT JOIN sums USING(bucket) ORDER BY bucket`,
    params,
  );
}

export function history({ uid, aid = null, limit = 5, page = 1 }) {
  return select(
    `SELECT t.id,t.transaction_date AS "transactionDate",t.amount,
      t.transaction_type AS "transactionType",t.merchant,a.id AS "accountId",
      a.account_name AS "accountName",a.currency,c.name AS "categoryName"
    FROM transactions t JOIN accounts a ON a.id=t.account_id AND a.user_id=t.user_id
    LEFT JOIN categories c ON c.id=t.category_id AND (c.user_id IS NULL OR c.user_id=$uid)
    WHERE t.user_id=$uid AND ($aid::bigint IS NULL OR t.account_id=$aid) AND t.transaction_date<=now()
    ORDER BY t.transaction_date DESC,t.id DESC LIMIT $limit OFFSET $offset`,
    { uid, aid, limit, offset: (page - 1) * limit },
  );
}
