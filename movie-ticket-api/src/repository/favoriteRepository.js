import FavoriteUsers from "../model/favoriteUserModel.js";

export const getByUserId = (userId) => FavoriteUsers.findOne({ user_id: userId });

export const createProfile = (userId) =>
  FavoriteUsers.create({ user_id: userId });

export const addToCart = (userId, item) =>
  FavoriteUsers.findOneAndUpdate(
    { user_id: userId },
    { $addToSet: { cart: item } },
    { new: true, runValidators: true },
  );

// toggle: dùng update với $push/$pull qua filter, trả doc mới
export const toggleArrayItem = (userId, field, itemId) =>
  FavoriteUsers.findOneAndUpdate(
    { user_id: userId },
    [
      { $set: { [field]: { $cond: [{ $in: [itemId, `$${field}`] }, { $setDifference: [`$${field}`, [itemId]] }, { $concatArrays: [`$${field}`, [itemId]] }] } } },
    ],
    { new: true },
  );

export const addPoints = (userId, points) =>
  FavoriteUsers.findOneAndUpdate(
    { user_id: userId },
    { $inc: { loyaltyPoints: points } },
    { new: true },
  );

export const redeemPoints = (userId, points) =>
  FavoriteUsers.findOneAndUpdate(
    { user_id: userId, loyaltyPoints: { $gte: points } },
    { $inc: { loyaltyPoints: -points } },
    { new: true, runValidators: true },
  );

export const updateMembershipLevel = (userId, level) =>
  FavoriteUsers.findOneAndUpdate(
    { user_id: userId },
    { $set: { membershipLevel: level } },
    { new: true },
  );

export const addCoupon = (userId, couponId) =>
  FavoriteUsers.findOneAndUpdate(
    { user_id: userId },
    { $addToSet: { coupons: couponId } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );

export const removeCoupon = (couponId) =>
  FavoriteUsers.updateMany(
    { coupons: couponId },
    { $pull: { coupons: couponId } },
  );

export const removeCouponFromUser = (userId, couponId) =>
  FavoriteUsers.findOneAndUpdate(
    { user_id: userId },
    { $pull: { coupons: couponId } },
    { new: true },
  );

export const removeCouponFromOtherUsers = (userId, couponId) =>
  FavoriteUsers.updateMany(
    { user_id: { $ne: userId }, coupons: couponId },
    { $pull: { coupons: couponId } },
  );

export const getCouponOwners = (couponId) =>
  FavoriteUsers.find({ coupons: couponId }).select("user_id");