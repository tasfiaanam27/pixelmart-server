import { betterAuth } from "better-auth";
import { MongoClient } from "mongodb";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { admin } from "better-auth/plugins";
import { ac, roles } from "./permissions.js";

const mongoUri = process.env.MONGODB_URI;
const authSecret = process.env.BETTER_AUTH_SECRET;

if (!mongoUri) {
  throw new Error("MONGODB_URI is missing from environment variables.");
}

if (!authSecret) {
  throw new Error("BETTER_AUTH_SECRET is missing from environment variables.");
}

if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
  throw new Error("Google OAuth credentials are missing from environment variables.");
}

const mongoClient = new MongoClient(mongoUri);
export const database = mongoClient.db("pixelmart");

const isProduction = process.env.NODE_ENV === "production";

export const auth = betterAuth({
  // MongoDB database
  database: mongodbAdapter(database, {
    client: mongoClient,
  }),

  // Better Auth configuration
  secret: authSecret,

  baseURL: process.env.BETTER_AUTH_URL || "http://localhost:5000",

  basePath: "/api/auth",

  // Cross-origin production cookie configuration
  advanced: {
    defaultCookieAttributes: {
      sameSite: isProduction ? "none" : "lax",
      secure: isProduction,
      httpOnly: true,
    },
  },

  trustedOrigins: [
    "http://localhost:3000",
    process.env.CLIENT_URL || "http://localhost:3000",
  ],

  // Email and password authentication
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
    maxPasswordLength: 128,
  },

  // Google authentication
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    },
  },

  // Allow verified Google accounts to link with existing accounts
  account: {
    accountLinking: {
      enabled: true,
      trustedProviders: ["google"],
    },
  },

  // Role-based access control
  plugins: [
    admin({
      ac,
      roles,
      defaultRole: "buyer",
      adminRoles: ["admin"],
    }),
  ],

  // Session configuration
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
});
