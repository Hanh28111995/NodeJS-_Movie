import FavoriteUsers from "../model/favoriteUserModel.js";

export const getByUserId = (userId) => FavoriteUsers.findOne({ user_id: userId });

export const getAllProfiles = ({ skip, limit }) =>
  FavoriteUsers.find()
    .populate("user_id", "username email userphone role")
    .sort({ updatedAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean();

export const countProfiles = () => FavoriteUsers.countDocuments();

export const getPopulatedProfileByUserId = (userId) =>
  FavoriteUsers.findOne({ user_id: userId })
    .populate("user_id", "username email userphone role")
    .lean();

export const updateProfileByUserId = (userId, data) =>
  FavoriteUsers.findOneAndUpdate(
    { user_id: userId },
    { $set: data },
    { new: true, runValidators: true },
  )
    .populate("user_id", "username email userphone role")
    .lean();

export const createProfile = (userId) =>
  FavoriteUsers.create({ user_id: userId });

export const ensureProfile = (userId) =>
  FavoriteUsers.findOneAndUpdate(
    { user_id: userId },
    { $setOnInsert: { user_id: userId } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );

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
