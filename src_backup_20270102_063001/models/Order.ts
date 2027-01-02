
import mongoose, { Schema, Document } from "mongoose";

export type OrderPaymentStatus =
  | "pending"
  | "paid"
  | "failed"
  | "refunded";

export type OrderStatus =
  | "pending"
  | "processing"
  | "completed"
  | "cancelled";

export interface IOrderItem {
  productId: string;
  sellerId: string;
  name: string;
  thumbnail: string;
  quantity: number;
  unitPrice: number;
  originalPrice: number;
  discount: number;
}

export interface IOrder extends Document {
  buyerId: string;
  items: IOrderItem[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  currency: string;
  paymentGateway: string;
  paymentStatus: OrderPaymentStatus;
  orderStatus: OrderStatus;
  stripeSessionId?: string;
  stripePaymentIntentId?: string;
  paidAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const orderItemSchema = new Schema<IOrderItem>(
  {
    productId: { type: String, required: true },
    sellerId: { type: String, required: true },
    name: { type: String, required: true },
    thumbnail: { type: String, default: "" },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    originalPrice: { type: Number, required: true, min: 0 },
    discount: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const orderSchema = new Schema<IOrder>(
  {
    buyerId: { type: String, required: true, index: true },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: {
        validator: (items: IOrderItem[]) => items.length > 0,
        message: "An order must contain at least one product.",
      },
    },
    subtotal: { type: Number, required: true, min: 0 },
    discount: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "usd" },
    paymentGateway: { type: String, default: "stripe" },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed", "refunded"],
      default: "pending",
    },
    orderStatus: {
      type: String,
      enum: ["pending", "processing", "completed", "cancelled"],
      default: "pending",
    },
    stripeSessionId: { type: String, index: true, sparse: true },
    stripePaymentIntentId: { type: String },
    paidAt: { type: Date },
  },
  { timestamps: true }
);

orderSchema.index({ buyerId: 1, createdAt: -1 });

const Order =
  mongoose.models.Order ||
  mongoose.model<IOrder>("Order", orderSchema);

export default Order;
