import { DataTypes } from "sequelize";
import { sequelize } from "../configs/database.config.js";
import { ACCOUNT_TYPES } from "../constants/account.constant.js";

const Account = sequelize.define(
  "Account",
  {
    id: {
      type: DataTypes.BIGINT,
      primaryKey: true,
      autoIncrement: true,
    },

    userId: {
      type: DataTypes.BIGINT,
      allowNull: false,
    },

    accountName: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },

    accountType: {
      type: DataTypes.ENUM(...ACCOUNT_TYPES),
      allowNull: false,
    },

    institutionName: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },

    currency: {
      type: DataTypes.STRING(3),
      defaultValue: "INR",
    },

    openingBalance: {
      type: DataTypes.DECIMAL(14, 2),
      allowNull: false,
      defaultValue: "0.00",
    },

    isActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
  },
  {
    tableName: "accounts",
    underscored: true,
    timestamps: true,

    indexes: [
      {
        unique: true,
        fields: ["user_id", "account_name"],
        where: {
          is_active: true,
        },
      },
    ],
  },
);

export default Account;
