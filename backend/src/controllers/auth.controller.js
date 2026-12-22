import User from "../models/user.model.js";
import Account from "../models/account.model.js";
import { sequelize } from "../configs/database.config.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import nodemailer from "nodemailer";
import dotenv from "dotenv";
import { Op } from "sequelize";

dotenv.config();

const register = async (req, res) => {
  try {
    const { firstName, lastName, MobileNo, email, passwordHash } = req.body;

    // 1. Check required fields
    if (!firstName || !lastName || !MobileNo || !email || !passwordHash) {
      return res.status(400).json({
        message:
          "Please provide first name, last name, mobile number, email, and password",
      });
    }

    // 2. Check whether user already exists
    const existingUser = await User.findOne({
      where: {
        [Op.or]: [{ MobileNo }, { email }],
      },
    });

    if (existingUser) {
      return res.status(400).json({
        message: "User already exists",
      });
    }

    // 3. Hash password
    const hashedPassword = await bcrypt.hash(passwordHash, 10);

    // 4. Create user and default account together
    const result = await sequelize.transaction(async (t) => {
      const user = await User.create(
        {
          firstName,
          lastName,
          MobileNo,
          email,
          passwordHash: hashedPassword,
        },
        { transaction: t },
      );

      // Automatically create default Cash account
      const account = await Account.create(
        {
          userId: user.id,
          accountName: "Cash",
          accountType: "cash",
        },
        { transaction: t },
      );

      return { user, account };
    });

    // 5. Generate JWT token
    const token = jwt.sign({ id: result.user.id }, process.env.JWT_SECRET, {
      expiresIn: "7d",
    });

    // 6. Return response without password hash
    return res.status(201).json({
      success: true,
      message: "User registered successfully",
      token,
      user: {
        id: result.user.id,
        firstName: result.user.firstName,
        lastName: result.user.lastName,
        MobileNo: result.user.MobileNo,
        email: result.user.email,
      },
      account: result.account,
    });
  } catch (error) {
    console.error("Registration error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

const login = async (req, res) => {
  try {
    const { MobileNo, email, passwordHash } = req.body;

    const user = await User.findOne({ where: { MobileNo, email } });
    if (!user) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    const isMatch = await bcrypt.compare(passwordHash, user.passwordHash);
    if (!isMatch) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET, {
      expiresIn: "7d",
    });

    res.json({ token, user });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const logout = async (req, res) => {
  try {
    // Invalidate the token on the client side by removing it from local storage or cookies
    res.json({ message: "Logged out successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export default { register, login, logout };
