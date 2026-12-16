
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
require("dotenv").config();

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: "100kb" }));

app.get("/", (req, res) => {
  res.json({
    app: "VidooCash",
    status: "online"
  });
});

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    service: "VidooCash Backend"
  });
});

const authRoutes = require("./auth");
app.use("/api/auth", authRoutes);

const userRoutes = require("./user");
app.use("/api/user", userRoutes);

const walletRoutes = require("./wallet");
app.use("/api/wallet", walletRoutes);

const vipRoutes = require("./vip");
app.use("/api/vip", vipRoutes);

const referralRoutes = require("./referral");
app.use("/api/referral", referralRoutes);

const withdrawalRoutes = require("./withdrawal");
app.use("/api/withdrawals", withdrawalRoutes);

const checkinRoutes = require("./checkin");
app.use("/api/checkin", checkinRoutes);

const videoRoutes = require("./videos");
app.use("/api/videos", videoRoutes);

const adminRoutes = require("./admin");
app.use("/api/admin", adminRoutes);

const transactionRoutes = require("./transactions");
app.use("/api/transactions", transactionRoutes);

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log("VidooCash backend berjalan di port " + PORT);
});
