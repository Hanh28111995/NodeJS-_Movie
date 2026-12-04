import express from "express";

import adminMoviesRouter from "./movie.js";
import adminTicketRouter from "./ticket.js";
import adminUserRouter from "./user.js";
import adminShowTimeRouter from "./showTime.js";
import adminSeatTypeRouter from "./seatType.js";
import adminTheaterRouter from "./theater.js";
import adminCinemaRouter from "./cinema.js";
import adminPromotionRouter from "./promotion.js";
import adminShopRouter from "./shop.js";
import adminBannerRouter from "./banner.js";
import scheduleGenRouter from "./schedulteGen.js";
import adminOrderRouter from "./order.js";
import adminCouponRouter from "./coupon.js";
import adminShiftRouter from "./shift.js";
import adminStaffShiftRouter from "./staffShift.js";
import adminFavoriteRouter from "./favorite.js";

const adminRouter = express.Router();

adminRouter.use("/movie", adminMoviesRouter);
adminRouter.use("/ticket", adminTicketRouter);
adminRouter.use("/user", adminUserRouter);
adminRouter.use("/showtime", adminShowTimeRouter);
adminRouter.use("/branch", adminCinemaRouter);
adminRouter.use("/theater", adminTheaterRouter);
adminRouter.use("/seatType", adminSeatTypeRouter);
adminRouter.use("/schedule-generator", scheduleGenRouter);
adminRouter.use("/promotion", adminPromotionRouter);
adminRouter.use("/shop", adminShopRouter);
adminRouter.use("/banner", adminBannerRouter);
adminRouter.use("/order", adminOrderRouter);
adminRouter.use("/shift", adminShiftRouter);
adminRouter.use("/staff-shift", adminStaffShiftRouter);
adminRouter.use("/coupon", adminCouponRouter);
adminRouter.use("/favorite", adminFavoriteRouter);


export default adminRouter;
