import mongoose from "mongoose";
import { nanoid } from "nanoid";

const couponSchema = new mongoose.Schema(
  {
    coupon_id: {
      type: String,
      default: () => nanoid(10),
      unique: true,
      trim: true,
    },
    code: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    discountType: {
      type: String,
      enum: ["percentage", "fixed"],
      required: true,
    },
    discountValue: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator(value) {
          const discountType =
            this instanceof mongoose.Query
              ? this.get("discountType")
              : this.discountType;
          return discountType !== "percentage" || value <= 100;
        },
        message: "Phần trăm giảm giá không được vượt quá 100",
      },
    },
    maxDiscount: {
      type: Number,
      required: true,
      min: 0,
    },
    minSubtotal: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalQuantity: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isInteger,
    },
    usedCount: {
      type: Number,
      default: 0,
      min: 0,
      validate: Number.isInteger,
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
    collection: "coupons",
  },
);

couponSchema.index({ startDate: 1, endDate: 1 });

const Coupons = mongoose.model("coupons", couponSchema);

export default Coupons;
