import redisClient from "../config/Redis.js";

const setCdnCacheHeaders = (res, ttlSeconds) => {
  res.setHeader(
    "Cache-Control",
    `public, max-age=0, s-maxage=${ttlSeconds}, stale-while-revalidate=30`,
  );
};

export const cacheMiddleware = (key, ttlSeconds = 300) => {
  return async (req, res, next) => {
    let cachedData;
    let redisAvailable = true;

    try {
      cachedData = await redisClient.get(key);
    } catch (err) {
      console.error(`Redis cache read failed for ${key}:`, err);
      redisAvailable = false;
    }

    if (cachedData) {
      try {
        const cachedResponse = JSON.parse(cachedData);
        if (
          cachedResponse?.statusCode === 200 &&
          Object.prototype.hasOwnProperty.call(cachedResponse, "body")
        ) {
          setCdnCacheHeaders(res, ttlSeconds);
          return res
            .status(cachedResponse.statusCode)
            .json(cachedResponse.body);
        }
      } catch (err) {
        console.error(`Invalid Redis cache entry for ${key}:`, err);
      }

      try {
        await redisClient.del(key);
      } catch (err) {
        console.error(`Redis cache cleanup failed for ${key}:`, err);
      }
    }

    const originalJson = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode === 200) {
        setCdnCacheHeaders(res, ttlSeconds);
        if (redisAvailable) {
          redisClient
            .set(
              key,
              JSON.stringify({ statusCode: res.statusCode, body }),
              { EX: ttlSeconds },
            )
            .catch((err) =>
              console.error(`Redis cache write failed for ${key}:`, err),
            );
        }
      }

      return originalJson(body);
    };

    return next();
  };
};
