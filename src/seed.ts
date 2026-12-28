import dotenv from "dotenv";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import User from "./models/User";

dotenv.config();

const demoUsers = [
  {
    name: "PixelMart Admin",
    email: "admin@pixelmart.demo",
    password: "PixelMart@2026!",
    role: "admin" as const,
    isApproved: true,
  },
  {
    name: "PixelMart Buyer",
    email: "buyer@pixelmart.demo",
    password: "PixelMart@2026!",
    role: "buyer" as const,
    isApproved: true,
  },
  {
    name: "PixelMart Seller",
    email: "seller@pixelmart.demo",
    password: "PixelMart@2026!",
    role: "seller" as const,
    isApproved: true,
  },
];

const seedUsers = async () => {
  try {
    if (!process.env.MONGODB_URI) {
      throw new Error("MONGODB_URI is missing");
    }

    await mongoose.connect(process.env.MONGODB_URI);
    console.log("Connected to MongoDB");

    for (const demoUser of demoUsers) {
      const hashedPassword = await bcrypt.hash(demoUser.password, 12);

      await User.findOneAndUpdate(
        { email: demoUser.email },
        {
          ...demoUser,
          password: hashedPassword,
        },
        { upsert: true, new: true, runValidators: true }
      );

      console.log(`Created/updated: ${demoUser.email}`);
    }

    console.log("Demo accounts seeded successfully!");
  } catch (error) {
    console.error("Seeding failed:", error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

seedUsers();