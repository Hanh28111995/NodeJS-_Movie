import { Router } from "express";
import * as couponController from "../../controller/admin/coupon.js";

const adminCouponRouter = Router();
adminCouponRouter.get("/all", couponController.getCoupons);
adminCouponRouter.get("/list", couponController.getCouponList);
adminCouponRouter.get("/:id/assignments", couponController.getCouponAssignments);
adminCouponRouter.post("/create", couponController.createCoupon);
adminCouponRouter.post("/:id/assign/bulk", couponController.bulkAssignCoupon);
adminCouponRouter.post("/:id/assign", couponController.assignCoupon);
adminCouponRouter.delete("/:id/assign/:userId", couponController.unassignCoupon);
adminCouponRouter.put("/:id", couponController.updateCoupon);
adminCouponRouter.delete("/:id", couponController.deleteCoupon);
adminCouponRouter.post("/validate", couponController.validateCoupon);
export default adminCouponRouter;