import mongoose from "mongoose";

const couponAssignmentSchema = new mongoose.Schema(
  {
    couponId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "coupons",
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "users",
      required: true,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "users",
      default: null,
    },
    status: {
      type: String,
      enum: ["active", "revoked"],
      default: "active",
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    assignedAt: {
      type: Date,
      default: Date.now,
    },
    source: {
      type: String,
      enum: ["admin", "bulk", "redeem"],
      default: "admin",
    },
  },
  {
    timestamps: true,
    collection: "coupon_assignments",
  },
);

couponAssignmentSchema.index({ couponId: 1, userId: 1 }, { unique: true });
couponAssignmentSchema.index({ couponId: 1, status: 1, createdAt: -1 });
couponAssignmentSchema.index({ userId: 1, createdAt: -1 });

const CouponAssignments = mongoose.model(
  "coupon_assignments",
  couponAssignmentSchema,
);

export default CouponAssignments;
