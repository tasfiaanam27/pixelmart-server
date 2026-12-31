import dotenv from "dotenv";
import { MongoClient } from "mongodb";

dotenv.config();

async function verifyExistingAccount() {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error("MONGODB_URI is missing.");
  }

  const client = new MongoClient(uri);

  try {
    await client.connect();

    const database = client.db("pixelmart");

    const result = await database.collection("user").updateOne(
      {
        email: "daiyanbindalil@gmail.com",
        role: "seller",
      },
      {
        $set: { emailVerified: true },
      }
    );

    if (result.matchedCount === 0) {
      throw new Error("Seller account not found. No changes made.");
    }

    console.log("Seller account email verification updated.");
    console.log("Existing role and account details preserved.");
  } finally {
    await client.close();
  }
}

verifyExistingAccount().catch(console.error);