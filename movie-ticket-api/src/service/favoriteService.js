import * as favoriteRepository from "../repository/favoriteRepository.js";
import * as couponRepository from "../repository/couponRepository.js";
import * as couponAssignmentRepository from "../repository/couponAssignmentRepository.js";
import User from "../model/userModel.js";
import { sendError, sendSuccess, sendServerError } from "../helper/client.js";
import { nanoid } from "nanoid";
import mongoose from "mongoose";

const POINTS_TO_VND_RATE = 1000;
const REDEEMED_COUPON_VALIDITY_DAYS = 30;

const createError = (message, statusCode) =>
  Object.assign(new Error(message), { statusCode });

const tierOf = (points) =>
  points >= 10000 ? "Platinum" : points >= 5000 ? "Gold" : points >= 1000 ? "Silver" : "Bronze";

const syncMembershipLevel = (userId, points) =>
  favoriteRepository.updateMembershipLevel(userId, tierOf(points));

const getOrCreate = async (userId) =>
  (await favoriteRepository.getByUserId(userId)) ||
  favoriteRepository.createProfile(userId);

const addCartItem = async (userId, item) => {
  await getOrCreate(userId);
  const profile = await favoriteRepository.addToCart(userId, item);
  if (!profile) throw new Error("Không thể cập nhật giỏ hàng");
  return profile;
};

export const getProfile = async (res, userId) => {
  try {
    const profile = await getOrCreate(userId);
    return sendSuccess(res, "Lấy hồ sơ thành công", profile);
  } catch { return sendServerError(res); }
};

export const toggleFavorite = async (res, userId, field, itemId) => {
  try {
    await getOrCreate(userId);
    const profile = await favoriteRepository.toggleArrayItem(userId, field, itemId);
    return sendSuccess(res, "Cập nhật yêu thích thành công", profile);
  } catch { return sendServerError(res); }
};

export const addTicketToCart = (userId, ticketId) =>
  addCartItem(userId, { ticket_id: ticketId });

export const addOrderToCart = (userId, orderId) =>
  addCartItem(userId, { order_id: orderId });

export const earnPoints = async (userId, points) => {
  // gọi từ orderService khi đơn hoàn tất — không trả res
  const profile = await favoriteRepository.addPoints(userId, points);
  if (profile && tierOf(profile.loyaltyPoints) !== profile.membershipLevel)
    await syncMembershipLevel(userId, profile.loyaltyPoints);
  return profile;
};

export const refreshMembershipLevel = syncMembershipLevel;

export const redeemPointsForCoupon = async (userId, points) => {
  if (!mongoose.isValidObjectId(userId))
    throw createError("Customer ID không hợp lệ", 400);
  if (!Number.isSafeInteger(points) || points <= 0)
    throw createError("Số điểm đổi phải là số nguyên dương", 400);

  const discountValue = points * POINTS_TO_VND_RATE;
  if (!Number.isSafeInteger(discountValue))
    throw createError("Số điểm đổi vượt quá giới hạn", 400);
  if (!(await User.exists({ _id: userId, role: "customer" })))
    throw createError("Không tìm thấy customer", 404);

  let coupon;
  let pointsSpent = false;
  try {
    await favoriteRepository.ensureProfile(userId);

    const startDate = new Date();
    const endDate = new Date(
      startDate.getTime() +
        REDEEMED_COUPON_VALIDITY_DAYS * 24 * 60 * 60 * 1000,
    );
    coupon = await couponRepository.createCoupon({
      code: `POINTS-${nanoid(10).toUpperCase()}`,
      isPublic: false,
      discountType: "fixed",
      discountValue,
      maxDiscount: discountValue,
      minSubtotal: 0,
      totalQuantity: 1,
      usedCount: 0,
      startDate,
      endDate,
    });

    const profile = await favoriteRepository.redeemPoints(userId, points);
    if (!profile) {
      await couponRepository.deleteCoupon(coupon._id);
      coupon = null;
      throw createError("Bạn không có đủ điểm để đổi coupon", 400);
    }
    pointsSpent = true;

    await syncMembershipLevel(userId, profile.loyaltyPoints);
    await couponAssignmentRepository.assignToUser(
      coupon._id,
      userId,
      null,
      "redeem",
    );

    return {
      coupon,
      pointsSpent: points,
      remainingPoints: profile.loyaltyPoints,
    };
  } catch (error) {
    if (pointsSpent) {
      try {
        const refundedProfile = await favoriteRepository.addPoints(
          userId,
          points,
        );
        if (refundedProfile)
          await syncMembershipLevel(userId, refundedProfile.loyaltyPoints);
        else
          console.error("Could not refund points after coupon redemption failure");
      } catch (refundError) {
        console.error(
          "Could not refund points after coupon redemption failure",
          refundError,
        );
      }
    }
    if (coupon) {
      try {
        await couponAssignmentRepository.unassignFromUser(coupon._id, userId);
        await couponRepository.deleteCoupon(coupon._id);
      } catch (cleanupError) {
        console.error(
          "Could not remove coupon after redemption failure",
          cleanupError,
        );
      }
    }
    if (error.statusCode) throw error;
    console.error("Could not redeem points for coupon", error);
    throw createError("Không thể đổi điểm thành coupon", 500);
  }
};