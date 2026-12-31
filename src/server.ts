import dotenv from "dotenv";
import connectDB from "./config/db.js";

dotenv.config();

async function startServer() {
  const express = (await import("express")).default;
  const cors = (await import("cors")).default;

  const { toNodeHandler } = await import("better-auth/node");
  const { auth } = await import("./lib/auth.js");

  const { authenticate, authorize } = await import(
    "./middleware/authMiddleware.js"
  );

  const { sellerApplicationRoutes } = await import(
    "./routes/sellerApplicationRoutes.js"
  );
  const { homeRoutes } = await import("./routes/homeRoutes.js");
  const { productRoutes } = await import("./routes/productRoutes.js");
  const { reviewRoutes } = await import("./routes/reviewRoutes.js");
  const { orderRoutes } = await import("./routes/orderRoutes.js");
  const { stripeWebhookRoutes } = await import(
    "./routes/stripeWebhookRoutes.js"
  );

  const app = express();
  const PORT = process.env.PORT || 5000;

  // CORS configuration
  app.use(
    cors({
      origin: (process.env.CLIENT_URL || "http://localhost:3000")
        .split(",")
        .map((origin) => origin.trim()),
      credentials: true,
    })
  );

  // Profile routes
  const { profileRoutes } = await import("./routes/profileRoutes.js");
  app.use("/api/profile", profileRoutes);

  // Better Auth routes
  app.all("/api/auth/{*any}", toNodeHandler(auth));

  // Stripe webhook must receive the raw request body.
  // Keep this BEFORE express.json().
  app.use(
    "/api/stripe/webhook",
    express.raw({ type: "application/json" }),
    stripeWebhookRoutes
  );

  // Request body parsers
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Application routes
  app.use("/api", sellerApplicationRoutes);
  app.use("/api/home", homeRoutes);
  app.use("/api/products", productRoutes);
  app.use("/api/reviews", reviewRoutes);
  app.use("/api/orders", orderRoutes);

  // Protected route test
  app.get("/api/test/protected", authenticate, (req, res) => {
    res.json({
      success: true,
      message: "You are authenticated.",
      user: req.user,
    });
  });

  // Admin route test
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

  // Seller route test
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

  // Buyer route test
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
    res.send("PixelMart API is running.");
  });

  // Health check
  app.get("/api/health", (_req, res) => {
    res.json({
      success: true,
      message: "PixelMart server is healthy.",
    });
  });

  // Connect database and start server
  try {
    await connectDB();

    app.listen(PORT, () => {
      console.log(`PixelMart server is running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start PixelMart server:", error);
    process.exit(1);
  }
}

startServer();
