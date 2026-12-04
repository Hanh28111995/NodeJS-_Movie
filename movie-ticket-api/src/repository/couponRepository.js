import mongoose from "mongoose";
import Coupons from "../model/couponModel.js";
import FavoriteUsers from "../model/favoriteUserModel.js";
import CouponAssignments from "../model/couponAssignmentModel.js";

// ==========================================
// 1. Admin quản lý coupon
// ==========================================
export const getAllCoupons = async () => {
  const coupons = await Coupons.find().sort({ createdAt: -1 }).lean();
  const couponIds = coupons.map((coupon) => coupon._id);
  const [assignmentCounts, legacyProfiles] = await Promise.all([
    CouponAssignments.aggregate([
      { $match: { couponId: { $in: couponIds }, status: "active" } },
      { $group: { _id: "$couponId", count: { $sum: 1 } } },
    ]),
    FavoriteUsers.collection
      .find(
        { coupons: { $in: couponIds } },
        { projection: { coupons: 1 } },
      )
      .toArray(),
  ]);
  const countsByCouponId = new Map(
    assignmentCounts.map(({ _id, count }) => [String(_id), count]),
  );
  for (const profile of legacyProfiles) {
    for (const couponId of profile.coupons) {
      const key = String(couponId);
      countsByCouponId.set(key, (countsByCouponId.get(key) ?? 0) + 1);
    }
  }

  return coupons.map((coupon) => ({
    ...coupon,
    assignedCount: countsByCouponId.get(String(coupon._id)) ?? 0,
  }));
};

export const getCouponsByOwnerId = async (userId) => {
  const [userCouponIds, legacyProfile, assignedCouponIds, legacyAssignedIds] =
    await Promise.all([
      CouponAssignments.distinct("couponId", { userId, status: "active" }),
      FavoriteUsers.collection.findOne(
        { user_id: new mongoose.Types.ObjectId(userId) },
        { projection: { coupons: 1 } },
      ),
      CouponAssignments.distinct("couponId"),
      FavoriteUsers.collection.distinct("coupons"),
    ]);
  const visibleCouponIds = [
    ...userCouponIds,
    ...(legacyProfile?.coupons ?? []),
  ];
  const assignedIds = [
    ...new Map(
      [...assignedCouponIds, ...legacyAssignedIds].map((id) => [String(id), id]),
    ).values(),
  ];

  return Coupons.find({
    $or: [
      { _id: { $in: visibleCouponIds } },
      {
        _id: { $nin: assignedIds },
        isPublic: { $ne: false },
      },
    ],
  })
    .select(
      "_id code discountType discountValue maxDiscount minSubtotal totalQuantity usedCount startDate endDate",
    )
    .sort({ createdAt: -1 });
};

export const createCoupon = (data) => Coupons.create(data);

export const getCouponById = (id) => Coupons.findById(id);

export const updateCoupon = (id, data) => 
  Coupons.findByIdAndUpdate(id, data, {
    new: true,
    runValidators: true,
  });

export const deleteCoupon = (id) => Coupons.findByIdAndDelete(id);

// ==========================================
// 3. Dùng trong quá trình Checkout
// ==========================================
export const getCouponByCode = (code) => 
  Coupons.findOne({ code: code.toUpperCase() });

export const incrementUsedCount = (id) =>
  Coupons.findOneAndUpdate(
    {
      _id: id,
      $expr: { $lt: ["$usedCount", "$totalQuantity"] },
    },
    { $inc: { usedCount: 1 } },
    { new: true },
  );