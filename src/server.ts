import dotenv from "dotenv";
import connectDB from "./config/db.js";

dotenv.config();

async function startServer() {
  // Load modules after dotenv so environment variables are available.
  const express = (await import("express")).default;
  const cors = (await import("cors")).default;
  const mongoose = (await import("mongoose")).default;

  const { toNodeHandler } = await import("better-auth/node");
  const { auth } = await import("./lib/auth.js");

  // Middleware
  const { authenticate, authorize } = await import(
    "./middleware/authMiddleware.js"
  );

  // Existing seller application routes
  const { sellerApplicationRoutes } = await import(
    "./routes/sellerApplicationRoutes.js"
  );

  // Homepage and marketplace routes
  const { homeRoutes } = await import("./routes/homeRoutes.js");
  const { productRoutes } = await import("./routes/productRoutes.js");
  const { reviewRoutes } = await import("./routes/reviewRoutes.js");

  const app = express();
  const PORT = process.env.PORT || 5000;

  // CORS configuration
  app.use(
    cors({
      origin: (
        process.env.CLIENT_URL || "http://localhost:3000"
      ).split(","),
      credentials: true,
    })
  );

  // Better Auth handler
  app.all("/api/auth/{*any}", toNodeHandler(auth));

  // Request body parsing
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Existing seller application routes
  app.use("/api", sellerApplicationRoutes);

  // Homepage and marketplace routes
  app.use("/api/home", homeRoutes);
  app.use("/api/products", productRoutes);
  app.use("/api/reviews", reviewRoutes);

  // Protected authentication test endpoint
  app.get("/api/test/protected", authenticate, (req, res) => {
    res.json({
      success: true,
      message: "You are authenticated.",
      user: req.user,
    });
  });

  // Admin authorization test endpoint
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

  // Seller authorization test endpoint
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

  // Buyer authorization test endpoint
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

  // API welcome endpoint
  app.get("/", (_req, res) => {
    res.json({
      success: true,
      message: "Welcome to PixelMart API!",
    });
  });

  // Health check endpoint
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

  // Connect to MongoDB and start server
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
