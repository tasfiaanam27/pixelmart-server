import { betterAuth } from "better-auth";
import { MongoClient } from "mongodb";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { admin } from "better-auth/plugins";
import { ac, roles } from "./permissions.js";

const mongoUri = process.env.MONGODB_URI;
const authSecret = process.env.BETTER_AUTH_SECRET;

if (!mongoUri) {
  throw new Error("MONGODB_URI is missing from the environment variables.");
}

if (!authSecret) {
  throw new Error("BETTER_AUTH_SECRET is missing from the environment variables.");
}

const mongoClient = new MongoClient(mongoUri);
const database = mongoClient.db("pixelmart");

export const auth = betterAuth({
  database: mongodbAdapter(database, {
    client: mongoClient,
  }),

  secret: authSecret,

  baseURL: process.env.BETTER_AUTH_URL || "http://localhost:5000",

  basePath: "/api/auth",

  trustedOrigins: [
    "http://localhost:3000",
    process.env.CLIENT_URL || "http://localhost:3000",
  ],

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
  },

  plugins: [
    admin({
      ac,
      roles,
      defaultRole: "buyer",
      adminRoles: ["admin"],
    }),
  ],

  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
});
