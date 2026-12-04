import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import User from "../model/userModel.js";
import userRepository from "../repository/userRepository.js";
import { auth as firebaseAuth } from "../middleware/firebase.js";
import { sendError } from "../helper/client.js";
import redisClient from "../config/Redis.js";

const generateToken = (payload, secret, expiresIn) => {
  return jwt.sign(payload, secret, { expiresIn });
};

export const login = async (username, password) => {
  const user = await User.findOne({ username });
  if (!user) {
    const error = new Error("Username doesnt exist");
    error.statusCode = 401;
    throw error;
  }

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) {
    const error = new Error("Incorrect password");
    error.statusCode = 401;
    throw error;
  }

  const payload = {
    id: user._id,
    username: user.username,
    role: user.role,
  };

  const accessToken = generateToken(payload, process.env.JWT_SECRET_KEY, "10m");
  const refreshToken = generateToken(
    payload,
    process.env.JWT_REFRESH_SECRET_KEY,
    "7d",
  );

  user.refreshToken = refreshToken;
  await user.save();

  return {
    user_inf: {
      id: user._id,
      username: user.username,
      email: user.email,
      role: user.role,
    },
    user_token: accessToken,
    refreshToken,
  };
};

export const logout = async (refreshToken, accessToken) => {
  if (refreshToken) {
    await User.updateOne({ refreshToken }, { $set: { refreshToken: "" } });
    await redisClient.set(`bl:refresh:${refreshToken}`, "revoked", {
      EX: 7 * 24 * 60 * 60,
    });
  }
  if (accessToken) {
    await redisClient.set(`bl:access:${accessToken}`, "revoked", {
      EX: 10 * 60,
    });
  }
};

export const register = async (userData) => {
  const { username, email, password } = userData;
  const existingUser = await User.findOne({ $or: [{ username }, { email }] });
  if (existingUser) throw new Error("Username or Email already exists");

  const hashedPassword = await bcrypt.hash(password, 10);
  const newUser = await userRepository.create({
    ...userData,
    password: hashedPassword,
    role: "customer",
  });

  return newUser;
};

export const refreshToken = async (token) => {
  if (!token) throw new Error("Missing refresh token");

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET_KEY);
  } catch (err) {
    throw new Error("Invalid or expired refresh token");
  }

  // Kiểm tra refresh token có tồn tại trong DB không (tránh dùng token đã logout)
  const user = await User.findOne({ refreshToken: token });
  if (!user) throw new Error("Refresh token has been revoked");

  const newAccessToken = jwt.sign(
    { id: decoded.id, username: decoded.username, role: decoded.role },
    process.env.JWT_SECRET_KEY,
    { expiresIn: "10m" },
  );
  return newAccessToken;
};

export const googleLogin = async (idToken) => {
  console.log("--- Google Login Debug ---");
  console.log("idToken type:", typeof idToken);
  console.log("idToken length:", idToken ? idToken.length : 0);

  if (!idToken) {
    throw new Error("idToken is missing in request body");
  }

  if (!firebaseAuth) {
    throw new Error(
      "Firebase Admin SDK chưa được cấu hình đúng. Vui lòng kiểm tra biến môi trường FIREBASE_SDK.",
    );
  }

  try {
    const decodedToken = await firebaseAuth.verifyIdToken(idToken);
    console.log("Decoded Token email:", decodedToken.email);
    const { email, name, picture, uid } = decodedToken;

    let user = await User.findOne({ email });

    if (!user) {
      user = await userRepository.create({
        username:
          name ||
          (email ? email.split("@")[0] : "user") + "_" + uid.substring(0, 5),
        email,
        avatar: picture,
        provider: "google",
        role: "customer",
      });
    } else if (user.provider === "local") {
      user.provider = "google";
      user.avatar = picture;
      await user.save();
    }

    const payload = {
      id: user._id,
      username: user.username,
      role: user.role,
    };

    const accessToken = generateToken(
      payload,
      process.env.JWT_SECRET_KEY,
      "10m",
    );
    const refreshToken = generateToken(
      payload,
      process.env.JWT_REFRESH_SECRET_KEY,
      "7d",
    );

    user.refreshToken = refreshToken;
    await user.save();

    return {
      user_inf: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
      },
      user_token: accessToken,
      refreshToken,
    };
  } catch (error) {
    console.error("Lỗi xác thực Google Token:", error.message);
    throw new Error(`Xác thực Google thất bại: ${error.message}`);
  }
};
