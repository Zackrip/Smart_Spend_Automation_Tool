import express from "express";
import authRoutes from "./routes/auth.route.js";
import "../src/models/index.model.js";
import authMiddleware from "./middlewares/auth.middleware.js";
import categoryRoutes from "./routes/category.route.js";
import transactionRoutes from "./routes/transaction.route.js";
import accountRoutes from "./routes/account.route.js";
import analyticsRoutes from "./routes/analytics.route.js";

const app = express();
app.use(express.json());

// auth routes
app.use("/api/v1/auth", authRoutes);

// category routes
app.use("/api/v1/categories", categoryRoutes);

// transaction routes
app.use("/api/v1/transactions", authMiddleware, transactionRoutes);

// account routes
app.use("/api/v1/accounts", authMiddleware, accountRoutes);

// analytics routes
app.use("/api/v1/analytics", analyticsRoutes(authMiddleware));

app.get("/", (req, res) => {
  res.send("Hello, World!");
});

export default app;
