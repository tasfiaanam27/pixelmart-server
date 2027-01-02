import mongoose, { Document, Schema } from "mongoose";

export type UserRole = "admin" | "buyer" | "seller";

export interface IUser extends Document {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  isApproved: boolean;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: ["admin", "buyer", "seller"],
      default: "buyer",
    },
    isApproved: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export default mongoose.model<IUser>("User", userSchema);