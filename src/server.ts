import dotenv from "dotenv";
import connectDB from "./config/db.js";

dotenv.config();

async function startServer() {
  const express = (await import("express")).default;
  const cors = (await import("cors")).default;
  const mongoose = (await import("mongoose")).default;

  const { toNodeHandler } = await import("better-auth/node");
  const { auth } = await import("./lib/auth.js");

  const { authenticate, authorize } = await import(
    "./middleware/authMiddleware.js"
  );

  const { sellerApplicationRoutes } = await import(
    "./routes/sellerApplicationRoutes.js"
  );

  const app = express();
  const PORT = process.env.PORT || 5000;

  app.use(
    cors({
      origin: (
        process.env.CLIENT_URL || "http://localhost:3000"
      ).split(","),
      credentials: true,
    })
  );

  // Better Auth
  app.all("/api/auth/{*any}", toNodeHandler(auth));

  // Body parsing
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Seller application routes
  app.use("/api", sellerApplicationRoutes);

  // Protected test route
  app.get("/api/test/protected", authenticate, (req, res) => {
    res.json({
      success: true,
      message: "You are authenticated.",
      user: req.user,
    });
  });

  // Admin test route
  app.get(
    "/api/test/admin",
    authenticate,
    authorize("admin"),
    (req, res) => {
      res.json({
        success: true,
        message: "Admin access granted.",
        user: req.user,
      });
    }
  );

  // Seller test route
  app.get(
    "/api/test/seller",
    authenticate,
    authorize("seller"),
    (req, res) => {
      res.json({
        success: true,
        message: "Seller access granted.",
        user: req.user,
      });
    }
  );

  // Buyer test route
  app.get(
    "/api/test/buyer",
    authenticate,
    authorize("buyer"),
    (req, res) => {
      res.json({
        success: true,
        message: "Buyer access granted.",
        user: req.user,
      });
    }
  );

  // Root route
  app.get("/", (_req, res) => {
    res.json({
      success: true,
      message: "Welcome to PixelMart API!",
    });
  });

  // Health check
  app.get("/api/health", (_req, res) => {
    res.json({
      success: true,
      message: "PixelMart server is healthy",
      database:
        mongoose.connection.readyState === 1
          ? "Connected"
          : "Disconnected",
    });
  });

  try {
    await connectDB();

    app.listen(PORT, () => {
      console.log(`PixelMart server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

startServer();
