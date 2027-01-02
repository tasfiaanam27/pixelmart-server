import mongoose, { Schema, Document } from "mongoose";

export type SellerApplicationStatus =
  | "pending"
  | "approved"
  | "rejected";

export interface ISellerApplication extends Document {
  userId: string;
  storeName: string;
  storeDescription: string;
  productCategory: string;
  portfolioUrl?: string;
  status: SellerApplicationStatus;
  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const sellerApplicationSchema = new Schema<ISellerApplication>(
  {
    userId: {
      type: String,
      required: true,
    },
    storeName: {
      type: String,
      required: true,
      trim: true,
    },
    storeDescription: {
      type: String,
      required: true,
      trim: true,
    },
    productCategory: {
      type: String,
      required: true,
      trim: true,
    },
    portfolioUrl: {
      type: String,
      trim: true,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      required: true,
    },
    adminNote: {
      type: String,
      trim: true,
    },
    reviewedBy: {
      type: String,
    },
    reviewedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent a user from having multiple pending applications.
// Rejected applications can be resubmitted as new applications.
sellerApplicationSchema.index(
  { userId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "pending" },
  }
);

sellerApplicationSchema.index({ status: 1, createdAt: -1 });

const SellerApplication =
  mongoose.models.SellerApplication ||
  mongoose.model<ISellerApplication>(
    "SellerApplication",
    sellerApplicationSchema
  );

export default SellerApplication;
