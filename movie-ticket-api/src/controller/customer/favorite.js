import * as favoriteService from "../../service/favoriteService.js";
import { sendError, sendSuccess } from "../../helper/client.js";
import asyncHandler from "../../util/asyncHandler.js";

export const getProfile = (req, res) =>
  favoriteService.getProfile(res, req.user?.id || req.body.user_id);

export const toggleMovie = (req, res) =>
  favoriteService.toggleFavorite(res, req.user?.id || req.body.user_id, "favoriteMovies", req.params.movieId);

export const toggleCinema = (req, res) =>
  favoriteService.toggleFavorite(res, req.user?.id || req.body.user_id, "favoriteCinemas", req.params.cinemaId);

export const redeemCoupon = asyncHandler(async (req, res) => {
  try {
    const result = await favoriteService.redeemPointsForCoupon(
      req.user.id,
      req.body.points,
    );
    return sendSuccess(res, "Đổi điểm thành coupon thành công", result);
  } catch (error) {
    if (error.statusCode)
      return sendError(res, error.message, error.statusCode);
    throw error;
  }
});