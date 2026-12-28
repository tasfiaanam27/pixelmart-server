
import dotenv from "dotenv";

dotenv.config();

async function startServer() {
  // Import application modules only after environment variables load.
  const express = (await import("express")).default;
  const cors = (await import("cors")).default;
  const mongoose = (await import("mongoose")).default;
  const { toNodeHandler } = await import("better-auth/node");
  const { default: connectDB } = await import("./config/db.js");
  const { auth } = await import("./lib/auth.js");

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

  // Better Auth must be mounted before express.json().
  app.all("/api/auth/{*any}", toNodeHandler(auth));

  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.get("/", (_req, res) => {
    res.json({
      success: true,
      message: "Welcome to PixelMart API!",
    });
  });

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
