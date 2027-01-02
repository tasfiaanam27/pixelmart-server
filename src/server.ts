import dotenv from "dotenv";
import connectDB from "./config/db.js";
import path from "node:path";

dotenv.config();

async function startServer() {
  const express = (await import("express")).default;
  const cors = (await import("cors")).default;

  const { toNodeHandler } = await import("better-auth/node");
  const { auth } = await import("./lib/auth.js");

  const { authenticate, authorize } = await import(
    "./middleware/authMiddleware.js"
  );

  const app = express();
  const PORT = process.env.PORT || 5000;

  // Allow local development and the deployed frontend.
  const allowedOrigins = [
    "http://localhost:3000",
    "https://pixelmart-client-ruby.vercel.app",
    ...(process.env.CLIENT_URL || "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  ];

  const corsOptions = {
    origin: (
      origin: string | undefined,
      callback: (error: Error | null, allowed?: boolean) => void
    ) => {
      // Allow requests without an Origin header, such as server-to-server.
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        console.warn(`CORS blocked origin: ${origin}`);
        callback(new Error("Origin not allowed by CORS"));
      }
    },
    credentials: true,
  };

  // IMPORTANT: CORS must be registered before ALL routes.
  app.use(cors(corsOptions));

  // Request body parsers.
  // Stripe webhook below receives raw body before JSON parsing.


  // Public uploaded files, if used by existing features.
  app.use(
    "/uploads/public",
    express.static(path.join(process.cwd(), "uploads", "public"))
  );

  // Better Auth routes.
  app.all("/api/auth/{*any}", toNodeHandler(auth));

  // Stripe webhook must receive the raw request body.
  app.use(
    "/api/stripe/webhook",
    express.raw({ type: "application/json" }),
    (await import("./module/order/stripeWebhookRoutes.js")).stripeWebhookRoutes
  );

  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Import application routes.
  const { sellerApplicationRoutes } = await import(
    "./module/seller/sellerApplicationRoutes.js"
  );
  const { homeRoutes } = await import("./module/home/homeRoutes.js");
  const { productRoutes } = await import("./module/product/productRoutes.js");
  const { aiRoutes } = await import("./module/ai/aiRoutes.js");
  const { reviewRoutes } = await import("./module/review/reviewRoutes.js");
  const { orderRoutes } = await import("./module/order/orderRoutes.js");
  const { profileRoutes } = await import("./module/user/profileRoutes.js");

  const { sellerDashboardRoutes } = await import(
    "./module/seller/sellerDashboardRoutes.js"
  );
  const { sellerProductsRoutes } = await import(
    "./module/seller/sellerProductsRoutes.js"
  );
  const { sellerProfileRoutes } = await import(
    "./module/seller/sellerProfileRoutes.js"
  );
  const { adminDashboardRoutes } = await import(
    "./module/admin/adminDashboardRoutes.js"
  );
  const { adminUserRoutes } = await import(
    "./module/user/adminUserRoutes.js"
  );
  const { adminProductRoutes } = await import(
    "./module/product/adminProductRoutes.js"
  );
  const { adminOrderRoutes } = await import(
    "./module/order/adminOrderRoutes.js"
  );
  const { adminPaymentRoutes } = await import(
    "./module/order/adminPaymentRoutes.js"
  );
  const { adminReviewRoutes } = await import(
    "./module/review/adminReviewRoutes.js"
  );

  app.use("/api/admin/reviews", adminReviewRoutes);

  app.use("/api/admin/payments", adminPaymentRoutes);

  app.use("/api/admin/orders", adminOrderRoutes);

  app.use("/api/admin/products", adminProductRoutes);
  app.use("/api/admin/users", adminUserRoutes);

  app.use("/api/admin", adminDashboardRoutes);

  // Seller routes.
  app.use("/api/sellers", sellerProfileRoutes);
  app.use("/api/seller/products", sellerProductsRoutes);
  app.use("/api/seller", sellerDashboardRoutes);

  // Other application routes.
  app.use("/api/profile", profileRoutes);
  app.use("/api", sellerApplicationRoutes);
  app.use("/api/home", homeRoutes);
  app.use("/api/products", productRoutes);
  app.use("/api/ai", aiRoutes);
  app.use("/api/reviews", reviewRoutes);
  app.use("/api/orders", orderRoutes);

  // Protected route test.
  app.get("/api/test/protected", authenticate, (req, res) => {
    res.json({
      success: true,
      message: "You are authenticated.",
      user: req.user,
    });
  });

  // Admin route test.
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

  // Seller route test.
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

  // Buyer route test.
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

  // Root route.
  app.get("/", (_req, res) => {
    res.send("PixelMart API is running.");
  });

  // Health check.
  app.get("/api/health", (_req, res) => {
    res.json({
      success: true,
      message: "PixelMart server is healthy.",
    });
  });

  // Connect database and start server.
  try {
    await connectDB();

    app.listen(PORT, () => {
      console.log(`PixelMart server is running on port ${PORT}`);
      console.log("Allowed frontend origins:", allowedOrigins);
    });
  } catch (error) {
    console.error("Failed to start PixelMart server:", error);
    process.exit(1);
  }
}

startServer();
