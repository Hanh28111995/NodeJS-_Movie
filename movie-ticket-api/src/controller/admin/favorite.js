import { sendError, sendSuccess } from "../../helper/client.js";
import asyncHandler from "../../util/asyncHandler.js";
import * as favoriteService from "../../service/admin/favoriteService.js";
import * as customerFavoriteService from "../../service/favoriteService.js";

const handleServiceError = (error, res) => {
  if (error.statusCode)
    return sendError(res, error.message, error.statusCode);
  if (error.name === "ValidationError" || error.name === "CastError")
    return sendError(res, error.message, 400);
  throw error;
};

export const getProfiles = asyncHandler(async (req, res) => {
  try {
    const result = await favoriteService.getProfiles(req.query);
    return sendSuccess(res, "Favorite profiles retrieved successfully", result);
  } catch (error) {
    return handleServiceError(error, res);
  }
});

export const getProfileByUserId = asyncHandler(async (req, res) => {
  try {
    const profile = await favoriteService.getProfileByUserId(req.params.userId);
    return sendSuccess(res, "Favorite profile retrieved successfully", profile);
  } catch (error) {
    return handleServiceError(error, res);
  }
});

export const updateProfileByUserId = asyncHandler(async (req, res) => {
  try {
    const profile = await favoriteService.updateProfileByUserId(
      req.params.userId,
      req.body,
    );
    return sendSuccess(res, "Favorite profile updated successfully", profile);
  } catch (error) {
    return handleServiceError(error, res);
  }
});

export const redeemCouponForUser = asyncHandler(async (req, res) => {
  try {
    const result = await customerFavoriteService.redeemPointsForCoupon(
      req.params.userId,
      req.body.points,
    );
    return sendSuccess(res, "Đổi điểm thành coupon thành công", result);
  } catch (error) {
    return handleServiceError(error, res);
  }
});
