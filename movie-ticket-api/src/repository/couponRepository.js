import Coupons from "../model/couponModel.js";
import FavoriteUsers from "../model/favoriteUserModel.js";

// ==========================================
// 1. Admin quản lý coupon
// ==========================================
export const getAllCoupons = async () => {
  const coupons = await Coupons.find().sort({ createdAt: -1 }).lean();
  const couponIds = coupons.map((coupon) => coupon._id);
  const ownerProfiles = await FavoriteUsers.find({
    coupons: { $in: couponIds },
  })
    .select("user_id coupons")
    .lean();
  const ownersByCouponId = new Map();

  for (const profile of ownerProfiles) {
    for (const couponId of profile.coupons) {
      ownersByCouponId.set(String(couponId), profile.user_id);
    }
  }

  return coupons.map((coupon) => ({
    ...coupon,
    assignedUserId: ownersByCouponId.get(String(coupon._id)) ?? null,
  }));
};

export const getCouponsByOwnerId = async (userId) => {
  const [userProfile, assignedCouponIds] = await Promise.all([
    FavoriteUsers.findOne({ user_id: userId }).select("coupons"),
    FavoriteUsers.distinct("coupons"),
  ]);
  const userCouponIds = userProfile?.coupons ?? [];

  return Coupons.find({
    $or: [
      { _id: { $in: userCouponIds } },
      { _id: { $nin: assignedCouponIds } },
    ],
  })
    .select(
      "_id coupon_id code discountType discountValue maxDiscount minSubtotal totalQuantity usedCount startDate endDate",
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