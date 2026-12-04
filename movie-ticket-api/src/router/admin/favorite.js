import { Router } from "express";
import * as favoriteController from "../../controller/admin/favorite.js";

const adminFavoriteRouter = Router();

adminFavoriteRouter.get("/all", favoriteController.getProfiles);
adminFavoriteRouter.get("/profile", favoriteController.getProfiles);
adminFavoriteRouter.post("/:userId/redeem", favoriteController.redeemCouponForUser);
adminFavoriteRouter.get("/:userId", favoriteController.getProfileByUserId);
adminFavoriteRouter.patch("/:userId", favoriteController.updateProfileByUserId);

export default adminFavoriteRouter;
