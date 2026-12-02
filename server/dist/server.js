// src/app.ts
import fs4 from "fs";
import path4 from "path";
import express from "express";
import cors from "cors";
import helmet from "helmet";

// src/config/env.ts
import fs from "fs";
import path from "path";
import dotenv from "dotenv";
var cwdEnv = path.resolve(process.cwd(), ".env");
var parentEnv = path.resolve(process.cwd(), "..", ".env");
if (fs.existsSync(parentEnv)) dotenv.config({ path: parentEnv });
if (fs.existsSync(cwdEnv) && cwdEnv !== parentEnv) dotenv.config({ path: cwdEnv });
function str(name, fallback = "") {
  return (process.env[name] ?? fallback).trim();
}
function num(name, fallback) {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw > 0 ? raw : fallback;
}
var env = {
  nodeEnv: str("NODE_ENV", "development"),
  isProduction: str("NODE_ENV", "development") === "production",
  port: num("PORT", 5174),
  clientOrigin: str("CLIENT_ORIGIN", "http://localhost:5173"),
  geminiApiKey: str("GEMINI_API_KEY"),
  geminiModel: str("GEMINI_MODEL", "gemini-2.5-flash"),
  firebaseServiceAccountJson: str("FIREBASE_SERVICE_ACCOUNT_JSON"),
  firebaseServiceAccountFile: str("FIREBASE_SERVICE_ACCOUNT_FILE"),
  firebaseProjectId: str("FIREBASE_PROJECT_ID"),
  firebaseClientEmail: str("FIREBASE_CLIENT_EMAIL"),
  firebasePrivateKey: str("FIREBASE_PRIVATE_KEY").replace(/\\n/g, "\n"),
  vapidPublicKey: str("VAPID_PUBLIC_KEY"),
  vapidPrivateKey: str("VAPID_PRIVATE_KEY"),
  vapidSubject: str("VAPID_SUBJECT", "mailto:wellness@example.com"),
  usdaApiKey: str("USDA_API_KEY"),
  pushStorePath: str("PUSH_STORE_PATH", "./data/push-store.json")
};
var capabilities = {
  ai: Boolean(env.geminiApiKey),
  firebaseClient: Boolean(str("VITE_FIREBASE_API_KEY") && str("VITE_FIREBASE_PROJECT_ID")),
  firebaseAdmin: Boolean(
    env.firebaseServiceAccountJson || env.firebaseServiceAccountFile || env.firebaseProjectId && env.firebaseClientEmail && env.firebasePrivateKey
  ),
  webPush: Boolean(env.vapidPublicKey && env.vapidPrivateKey),
  usda: Boolean(env.usdaApiKey)
};

// src/utils/logger.ts
function write(level, message, meta) {
  const line = {
    level,
    time: (/* @__PURE__ */ new Date()).toISOString(),
    message,
    ...meta && typeof meta === "object" ? { meta } : {}
  };
  const serialized = JSON.stringify(line);
  if (level === "error") console.error(serialized);
  else if (level === "warn") console.warn(serialized);
  else console.log(serialized);
}
var logger = {
  info: (message, meta) => write("info", message, meta),
  warn: (message, meta) => write("warn", message, meta),
  error: (message, error) => {
    let detail = void 0;
    if (error instanceof Error) detail = { name: error.name, message: error.message };
    else if (error) detail = { message: String(error) };
    write("error", message, detail);
  }
};

// src/config/firebaseAdmin.ts
import fs2 from "fs";
import path2 from "path";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
var app = null;
var attempted = false;
function readServiceAccount() {
  try {
    if (env.firebaseServiceAccountJson) {
      const raw = env.firebaseServiceAccountJson.trim();
      const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
      return JSON.parse(json);
    }
    if (env.firebaseServiceAccountFile) {
      const p = path2.isAbsolute(env.firebaseServiceAccountFile) ? env.firebaseServiceAccountFile : path2.resolve(process.cwd(), env.firebaseServiceAccountFile);
      return JSON.parse(fs2.readFileSync(p, "utf8"));
    }
    if (env.firebaseProjectId && env.firebaseClientEmail && env.firebasePrivateKey) {
      return {
        project_id: env.firebaseProjectId,
        client_email: env.firebaseClientEmail,
        private_key: env.firebasePrivateKey
      };
    }
  } catch (error) {
    logger.error("Failed to parse Firebase service account credentials", error);
  }
  return null;
}
function getFirebaseAdmin() {
  if (attempted) return app;
  attempted = true;
  const existing = getApps();
  if (existing.length > 0) {
    app = existing[0] ?? null;
    return app;
  }
  const account = readServiceAccount();
  if (!account) {
    logger.warn("Firebase Admin is not configured. Signed-in API requests are disabled; guest mode still works.");
    return null;
  }
  try {
    app = initializeApp({ credential: cert(account) });
    logger.info("Firebase Admin initialized");
    return app;
  } catch (error) {
    logger.error("Firebase Admin initialization failed", error);
    app = null;
    return null;
  }
}
async function verifyIdToken(token) {
  const adminApp = getFirebaseAdmin();
  if (!adminApp) return null;
  return getAuth(adminApp).verifyIdToken(token);
}

// src/utils/errors.ts
var ApiError = class extends Error {
  status;
  code;
  details;
  constructor(status, code, message, details) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
};
var aiNotConfigured = () => new ApiError(
  503,
  "AI_NOT_CONFIGURED",
  "The Gemini API key is not configured on the server. Add GEMINI_API_KEY to the root .env file and restart the API. No AI result has been generated."
);

// src/middleware/auth.ts
var GUEST_ID_PATTERN = /^guest_[a-zA-Z0-9-]{8,80}$/;
async function optionalAuth(req, _res, next) {
  try {
    const header = req.header("authorization");
    if (header?.startsWith("Bearer ")) {
      const token = header.slice(7).trim();
      const decoded = await verifyIdToken(token);
      if (!decoded) {
        return next(
          new ApiError(
            503,
            "FIREBASE_ADMIN_NOT_CONFIGURED",
            "This deployment uses Firebase Authentication but the server has no Firebase Admin credentials, so the signed-in token could not be verified. Configure FIREBASE_SERVICE_ACCOUNT_JSON or use guest mode."
          )
        );
      }
      req.authUser = {
        uid: decoded.uid,
        email: decoded.email,
        name: typeof decoded.name === "string" ? decoded.name : void 0,
        isGuest: false
      };
      return next();
    }
    const guestId = req.header("x-guest-id")?.trim();
    if (guestId && GUEST_ID_PATTERN.test(guestId)) {
      req.authUser = { uid: guestId, isGuest: true };
      return next();
    }
    return next();
  } catch (error) {
    return next(error);
  }
}
function requireAuth(req, res, next) {
  if (!req.authUser) {
    return res.status(401).json({
      error: {
        code: "AUTH_REQUIRED",
        message: "Sign in or start guest mode before using this feature."
      }
    });
  }
  return next();
}

// src/middleware/rateLimit.ts
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
var handler = (_req, res) => {
  res.status(429).json({
    error: {
      code: "RATE_LIMITED",
      message: "Too many requests. Please wait a few minutes and try again."
    }
  });
};
var generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1e3,
  limit: 600,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler
});
var aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1e3,
  limit: 40,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler,
  keyGenerator: (req) => req.authUser?.uid ?? ipKeyGenerator(req.ip ?? "")
});

// src/middleware/errorHandler.ts
import multer from "multer";
import { ZodError } from "zod";
function notFound(req, res) {
  res.status(404).json({ error: { code: "NOT_FOUND", message: `No API route for ${req.method} ${req.path}` } });
}
function errorHandler(error, req, res, _next) {
  if (res.headersSent) return;
  if (error instanceof ApiError) {
    if (error.status >= 500) logger.error(`API error on ${req.method} ${req.path}`, error);
    res.status(error.status).json({
      error: { code: error.code, message: error.message, ...error.details ? { details: error.details } : {} }
    });
    return;
  }
  if (error instanceof ZodError) {
    res.status(502).json({
      error: {
        code: "INVALID_AI_RESPONSE",
        message: "The AI returned an unexpected response, so it was not displayed. Please try again."
      }
    });
    return;
  }
  if (error instanceof multer.MulterError) {
    res.status(400).json({
      error: {
        code: "UPLOAD_ERROR",
        message: error.code === "LIMIT_FILE_SIZE" ? "The image is too large. Please use an image under 6 MB." : "The image could not be uploaded."
      }
    });
    return;
  }
  logger.error(`Unhandled error on ${req.method} ${req.path}`, error);
  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "Something went wrong on the server. Please try again." }
  });
}

// src/routes/nutrition.ts
import { Router } from "express";
import { z as z2 } from "zod";

// src/middleware/upload.ts
import multer2 from "multer";
var ALLOWED = /* @__PURE__ */ new Set(["image/jpeg", "image/png", "image/webp"]);
var upload = multer2({
  storage: multer2.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!ALLOWED.has(file.mimetype)) {
      callback(new ApiError(400, "INVALID_IMAGE_TYPE", "Please upload a JPEG, PNG or WebP image."));
      return;
    }
    callback(null, true);
  }
});
function imageUpload(req, res, next) {
  upload.single("image")(req, res, (error) => {
    if (error) return next(error);
    return next();
  });
}
function requireImage(req) {
  if (!req.file) {
    throw new ApiError(400, "IMAGE_REQUIRED", "Please choose or capture a photo first.");
  }
  if (req.file.size < 1024) {
    throw new ApiError(400, "IMAGE_TOO_SMALL", "That image looks too small or empty. Please try another photo.");
  }
  return {
    base64: req.file.buffer.toString("base64"),
    mimeType: req.file.mimetype
  };
}

// src/services/ai.ts
import { GoogleGenAI } from "@google/genai";

// src/schemas/ai.ts
import { z } from "zod";
var languageSchema = z.enum(["en", "hi", "kn"]);
var mealTypeSchema = z.enum(["breakfast", "mid_morning", "lunch", "evening_snack", "dinner"]);
var foodRecognitionResponseSchema = z.object({
  foods: z.array(
    z.object({
      name: z.string().min(1).max(120),
      confidence: z.enum(["high", "medium", "low"]),
      ingredients: z.array(z.string().min(1).max(80)).max(25).default([]),
      dishType: z.string().max(100).default("unknown"),
      preparation: z.string().max(120).default("unknown"),
      portionEstimate: z.enum(["small", "medium", "large", "unknown"]).default("unknown"),
      notes: z.string().max(300).default("")
    })
  ).min(1).max(8),
  imageQuality: z.enum(["clear", "acceptable", "poor"]).default("acceptable"),
  notes: z.string().max(600).default(""),
  disclaimer: z.string().max(600)
});
var ingredientResponseSchema = z.object({
  dishGuess: z.string().max(120).nullable().default(null),
  ingredients: z.array(
    z.object({
      name: z.string().min(1).max(80),
      confidence: z.enum(["high", "medium", "low"]),
      alternatives: z.array(z.string().max(80)).max(5).default([]),
      commonUses: z.array(z.string().max(120)).max(4).default([]),
      allergenWarnings: z.array(z.string().max(100)).max(5).default([]),
      nutritionNote: z.string().max(250).default("")
    })
  ).min(1).max(20),
  overallNotes: z.string().max(600).default(""),
  disclaimer: z.string().max(600)
});
var nullableNumber = z.number().min(0).max(1e6).nullable();
var labelResponseSchema = z.object({
  productName: z.string().max(160).nullable(),
  servingSize: z.string().max(80).nullable(),
  energyKcal: nullableNumber,
  proteinG: nullableNumber,
  carbohydrateG: nullableNumber,
  fatG: nullableNumber,
  sugarG: nullableNumber,
  fibreG: nullableNumber,
  sodiumMg: nullableNumber,
  ingredientList: z.array(z.string().max(120)).max(60).nullable(),
  confidence: z.enum(["high", "medium", "low"]),
  missingFields: z.array(z.string().max(80)).max(15).default([]),
  notes: z.string().max(600).default(""),
  disclaimer: z.string().max(600)
});
var dietItemSchema = z.object({
  name: z.string().min(1).max(100),
  quantity: z.string().min(1).max(100),
  grams: z.number().min(1).max(2e3).optional(),
  alternatives: z.array(
    z.object({
      name: z.string().min(1).max(100),
      quantity: z.string().min(1).max(100),
      grams: z.number().min(1).max(2e3).optional()
    })
  ).max(4).default([])
});
var plannedMealSchema = z.object({
  mealType: mealTypeSchema,
  time: z.string().regex(/^\d{2}:\d{2}$/),
  items: z.array(dietItemSchema).min(1).max(6),
  note: z.string().max(300).default("")
});
var dietPlanResponseSchema = z.object({
  meals: z.array(plannedMealSchema).min(1).max(5),
  summary: z.string().min(1).max(900),
  safetyNote: z.string().max(600).default("")
});
var recoveryResponseSchema = z.object({
  message: z.string().min(1).max(700),
  nextStep: z.string().min(1).max(500),
  snackSuggestion: z.string().max(400).nullable().default(null),
  timingAdjustment: z.string().max(400).nullable().default(null),
  encouragement: z.string().max(400).default(""),
  disclaimer: z.string().max(600)
});
var mealTimingsSchema = z.object({
  breakfast: z.string().regex(/^\d{2}:\d{2}$/).default("08:00"),
  mid_morning: z.string().regex(/^\d{2}:\d{2}$/).default("11:00"),
  lunch: z.string().regex(/^\d{2}:\d{2}$/).default("13:00"),
  evening_snack: z.string().regex(/^\d{2}:\d{2}$/).default("17:00"),
  dinner: z.string().regex(/^\d{2}:\d{2}$/).default("20:00")
});
var dietPreferencesSchema = z.object({
  foodPreference: z.enum(["vegetarian", "eggetarian", "non_vegetarian", "vegan"]).default("vegetarian"),
  allergies: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  dislikes: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  cuisines: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  region: z.string().trim().max(80).optional(),
  mealTimings: mealTimingsSchema.default({
    breakfast: "08:00",
    mid_morning: "11:00",
    lunch: "13:00",
    evening_snack: "17:00",
    dinner: "20:00"
  }),
  notes: z.string().trim().max(400).optional(),
  language: languageSchema.default("en")
});
var generateDietRequestSchema = z.object({
  preferences: dietPreferencesSchema,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  onlyMeal: mealTypeSchema.optional()
});
var recoveryRequestSchema = z.object({
  missedMeal: z.object({
    mealType: mealTypeSchema,
    plannedTime: z.string().max(10),
    items: z.array(z.string().max(100)).max(10).default([])
  }),
  status: z.enum(["skipped", "delayed", "replaced"]),
  preferences: dietPreferencesSchema,
  remainingMeals: z.array(z.object({ mealType: mealTypeSchema, time: z.string().max(10), items: z.array(z.string().max(100)).max(10) })).max(6).default([]),
  availableIngredients: z.array(z.string().max(60)).max(20).default([]),
  localTime: z.string().max(10),
  recentMeals: z.array(z.string().max(160)).max(8).default([])
});
var chatRequestSchema = z.object({
  message: z.string().trim().min(1).max(2e3),
  language: languageSchema.default("en"),
  context: z.object({
    name: z.string().max(80).optional(),
    foodPreference: z.string().max(30).optional(),
    allergies: z.array(z.string().max(60)).max(20).optional(),
    region: z.string().max(80).optional(),
    wakeTime: z.string().max(10).optional(),
    sleepTime: z.string().max(10).optional(),
    recentMeals: z.array(z.string().max(160)).max(10).optional(),
    todaysPlan: z.array(z.string().max(160)).max(10).optional(),
    upcomingReminders: z.array(z.string().max(120)).max(10).optional(),
    availableIngredients: z.array(z.string().max(60)).max(20).optional(),
    page: z.string().max(40).optional()
  }).default({})
});
var pushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(1e3),
  keys: z.object({
    p256dh: z.string().min(20).max(300),
    auth: z.string().min(8).max(100)
  })
});
var pushSyncSchema = z.object({
  subscription: pushSubscriptionSchema,
  timezone: z.string().min(1).max(80),
  enabled: z.boolean().default(true),
  reminders: z.array(
    z.object({
      id: z.string().min(1).max(80),
      title: z.string().min(1).max(140),
      body: z.string().max(300).default(""),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      days: z.array(z.number().int().min(0).max(6)).max(7).nullable().default(null),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null)
    })
  ).max(80)
});

// src/services/ai.ts
var client = null;
function getClient() {
  if (!env.geminiApiKey) throw aiNotConfigured();
  if (!client) {
    client = new GoogleGenAI({ apiKey: env.geminiApiKey, httpOptions: { timeout: 6e4 } });
  }
  return client;
}
var LANGUAGE_NAMES = { en: "English", hi: "Hindi (Devanagari script)", kn: "Kannada script" };
var SAFETY_BASE = `You are Svasthya, an educational wellness support assistant for the general public in India.
Hard rules:
- You do not diagnose diseases, interpret test results, prescribe medicines, recommend dosages, or change a prescribed medicine schedule. Never suggest starting or stopping any medicine.
- You never recommend extreme diets, very low calorie intake, prolonged fasting, compensatory fasting, purging, excessive exercise, skipping meals to "compensate", or rapid weight loss. You never shame or guilt a user about food, body size or missed habits.
- If the user describes potentially serious symptoms (for example chest pain, breathing difficulty, fainting, severe dehydration, high fever with confusion, signs of stroke, severe allergic reaction, thoughts of self-harm), advise them to seek urgent professional or emergency care. You are not an emergency service.
- Clearly separate traditional Ayurvedic knowledge from established scientific evidence. Do not claim traditional practices are proven unless that is accurate, and never invent references or studies.
- Do not fabricate precise nutrition values. When nutrition is requested, say that values depend on recipe and portion and direct the user to the food database; the app calculates numbers from a curated database.
- Prefer practical, small, sustainable suggestions. Ask clarifying questions when needed. Be warm, concise and non-judgemental.
- Answer in the requested language.`;
var DISCLAIMER = "This is general educational information, not medical advice or a diagnosis. For personal health concerns, consult a qualified healthcare professional.";
function localizedInstruction(language) {
  return `Write all human-readable explanation fields in ${LANGUAGE_NAMES[language]}. Keep food names in English (you may add a local name in brackets) so they can be matched to the nutrition database.`;
}
function stripJsonFence(text) {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced?.[1] ?? trimmed;
}
function extractJsonObject(text) {
  const cleaned = stripJsonFence(text);
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) return cleaned.slice(start, end + 1);
  return cleaned;
}
async function generateContent(parts, systemInstruction, options) {
  const ai = getClient();
  const config = {
    systemInstruction,
    temperature: options.temperature ?? 0.35,
    maxOutputTokens: options.maxOutputTokens ?? 4096
  };
  if (options.json) config.responseMimeType = "application/json";
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model: env.geminiModel,
        contents: [{ role: "user", parts }],
        config
      });
      const text = response.text;
      if (!text || !text.trim()) {
        throw new ApiError(502, "AI_EMPTY_RESPONSE", "The AI returned an empty response. Please try again.");
      }
      return text;
    } catch (error) {
      lastError = error;
      if (error instanceof ApiError) throw error;
      const status2 = error.status;
      const retryable = status2 === 429 || status2 === 500 || status2 === 503 || status2 === 504;
      if (!retryable || attempt === 1) break;
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
  }
  logger.error("Gemini request failed", lastError);
  const status = lastError.status;
  if (status === 401 || status === 403) {
    throw new ApiError(503, "AI_AUTH_FAILED", "The Gemini API key was rejected. Check GEMINI_API_KEY on the server. No AI result was generated.");
  }
  if (status === 429) {
    throw new ApiError(503, "AI_RATE_LIMITED", "The Gemini API is temporarily rate limited. Please wait a minute and try again.");
  }
  throw new ApiError(502, "AI_UNAVAILABLE", "The AI service could not be reached. Please try again. No placeholder result has been generated.");
}
function parseJsonResponse(raw, schema) {
  let parsed;
  try {
    parsed = JSON.parse(extractJsonObject(raw));
  } catch {
    throw new ApiError(502, "INVALID_AI_RESPONSE", "The AI response could not be read. Please try again.");
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    logger.warn("AI response failed schema validation", { issues: result.error.issues.length });
    throw new ApiError(502, "INVALID_AI_RESPONSE", "The AI returned an unexpected format, so it was not displayed. Please try again.");
  }
  return result.data;
}
async function analyzeFoodImage(image, language, userNote = "") {
  const system = `${SAFETY_BASE}
You are analysing one food photograph. Identify only what is reasonably visible.
Rules:
- Do NOT calculate or invent calories, grams, macros or micronutrients. Another system calculates nutrition from a database.
- Give every food a confidence rating. Use "low" when uncertain.
- Never invent ingredients that are not plausible from the image. List visible or strongly implied ingredients only.
- Portion estimate must be a category (small/medium/large/unknown), not grams.
- Mention when multiple dishes are mixed together or the image is unclear.
- ${localizedInstruction(language)}
Return JSON exactly matching this shape:
{"foods":[{"name":"food name in English","confidence":"high|medium|low","ingredients":["..."],"dishType":"...","preparation":"...","portionEstimate":"small|medium|large|unknown","notes":"..."}],"imageQuality":"clear|acceptable|poor","notes":"...","disclaimer":"${DISCLAIMER.replace(/"/g, "'")}"}`;
  const prompt = userNote.trim() ? `User note about the photo (may help, may be wrong): ${userNote.trim().slice(0, 300)}
Identify the food in this image. Return JSON only.` : "Identify the food in this image. Return JSON only.";
  const raw = await generateContent(
    [{ inlineData: { mimeType: image.mimeType, data: image.base64 } }, { text: prompt }],
    system,
    { json: true, temperature: 0.2, maxOutputTokens: 1800 }
  );
  return parseJsonResponse(raw, foodRecognitionResponseSchema);
}
async function analyzeIngredients(image, language) {
  const system = `${SAFETY_BASE}
You are identifying visible ingredients in a food photograph for an educational ingredient scanner.
Rules:
- Identify only ingredients that are visible or strongly implied by the dish. Mark uncertain items "low".
- Provide common culinary alternatives, typical uses and well-known allergen warnings where relevant. Do not claim an allergen-free status.
- Do not produce nutrition numbers. A database handles nutrition separately.
- ${localizedInstruction(language)}
Return JSON with: dishGuess (string or null), ingredients (array of {name, confidence, alternatives[], commonUses[], allergenWarnings[], nutritionNote}), overallNotes, disclaimer.`;
  const raw = await generateContent(
    [{ inlineData: { mimeType: image.mimeType, data: image.base64 } }, { text: "List the visible ingredients. Return JSON only." }],
    system,
    { json: true, temperature: 0.25, maxOutputTokens: 2e3 }
  );
  return parseJsonResponse(raw, ingredientResponseSchema);
}
async function analyzeLabel(image, language) {
  const system = `${SAFETY_BASE}
You extract data from a packaged-food nutrition label using OCR and vision.
Rules:
- Transcribe only values that are actually visible and legible. If a field is missing or unclear, return null for it and add it to missingFields. NEVER guess, estimate or calculate missing values.
- Use the units shown; convert energy to kcal only if clearly displayed (1 kcal = 4.184 kJ). If conversion basis is unclear, leave energyKcal null.
- Sodium should be in mg if shown. If only salt is shown, do not convert it; leave sodiumMg null and note it.
- Preserve the ingredient list as short strings.
- Confidence reflects legibility, not product quality.
- ${localizedInstruction(language)}
Return JSON with: productName, servingSize, energyKcal, proteinG, carbohydrateG, fatG, sugarG, fibreG, sodiumMg, ingredientList (array or null), confidence, missingFields[], notes, disclaimer.`;
  const raw = await generateContent(
    [{ inlineData: { mimeType: image.mimeType, data: image.base64 } }, { text: "Read this nutrition label. Return JSON only. Do not guess missing values." }],
    system,
    { json: true, temperature: 0.1, maxOutputTokens: 1800 }
  );
  return parseJsonResponse(raw, labelResponseSchema);
}
function preferenceBlock(preferences) {
  return JSON.stringify({
    foodPreference: preferences.foodPreference,
    allergiesMustAvoid: preferences.allergies,
    dislikesAvoid: preferences.dislikes,
    preferredCuisines: preferences.cuisines,
    region: preferences.region ?? "India (unspecified)",
    mealTimings: preferences.mealTimings,
    additionalNotes: preferences.notes ?? ""
  });
}
async function generateDietPlan(preferences, onlyMeal) {
  const system = `${SAFETY_BASE}
You are creating a practical, balanced one-day Indian meal plan for an adult member of the public. This is general educational guidance, not a prescribed diet.
Rules:
- Include exactly these meals unless told to generate only one: breakfast, mid_morning, lunch, evening_snack, dinner, at the user's meal timings.
- Use familiar Indian foods and respect the food preference and allergies absolutely. Never include an allergen. If a preference is vegan, exclude all dairy, egg, meat and fish.
- Each meal should have 1\u20134 items, normally including a vegetable/fruit, a protein source and a whole-grain or millet staple.
- Use realistic portion descriptions (e.g. "2 idli (80 g)") and include grams when reasonably estimable. Do not use extreme portions.
- Include 1\u20133 simple alternatives per item, suitable for the same meal.
- Do not set calorie targets, weight-loss targets or macro targets. Do not suggest supplements, fasting or meal replacement products.
- Mention that portions may need individual adjustment. Keep the summary supportive and non-judgemental.
- Food names must be in English for database matching. Explanation fields and notes in the requested language.
- ${localizedInstruction(preferences.language)}
- The requested meal type, if any, is: ${onlyMeal ?? "all five meals"}.
Return JSON with: meals (array of {mealType, time, items:[{name, quantity, grams?, alternatives:[{name, quantity, grams?}]}], note}), summary, safetyNote.`;
  const prompt = `Create the meal plan for this user. Preferences JSON:
${preferenceBlock(preferences)}
Today is ${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}. Return JSON only.`;
  const raw = await generateContent([{ text: prompt }], system, { json: true, temperature: 0.55, maxOutputTokens: 3500 });
  return parseJsonResponse(raw, dietPlanResponseSchema);
}
async function recoverMissedMeal(payload) {
  const system = `${SAFETY_BASE}
You help a user respond calmly to a missed, delayed or replaced planned meal.
Rules:
- The user may have skipped or delayed a meal. NEVER recommend skipping another meal, compensatory fasting, purging, excessive exercise, overeating, or "making up" calories. Never induce guilt. Normalise occasional missed meals.
- Suggest a reasonable next step based on time of day, the remaining plan, available ingredients and preferences. A snack is appropriate only if the user is hungry and the next meal is far away.
- Do not prescribe exact calorie deficits or targets.
- Keep the response practical, kind and brief.
- ${localizedInstruction(payload.preferences.language)}
Return JSON with: message, nextStep, snackSuggestion (string or null), timingAdjustment (string or null), encouragement, disclaimer.`;
  const prompt = `Missed meal context JSON:
${JSON.stringify({
    missedMeal: payload.missedMeal,
    status: payload.status,
    preferences: {
      foodPreference: payload.preferences.foodPreference,
      allergies: payload.preferences.allergies,
      dislikes: payload.preferences.dislikes,
      region: payload.preferences.region ?? null
    },
    remainingMeals: payload.remainingMeals,
    availableIngredients: payload.availableIngredients,
    localTime: payload.localTime,
    recentMeals: payload.recentMeals
  })}
Give supportive, practical next steps. Return JSON only.`;
  const raw = await generateContent([{ text: prompt }], system, { json: true, temperature: 0.4, maxOutputTokens: 1200 });
  return parseJsonResponse(raw, recoveryResponseSchema);
}
async function assistantChat(message, language, context) {
  const parsed = chatRequestSchema.safeParse({ message, language, context });
  if (!parsed.success) {
    throw new ApiError(400, "VALIDATION_ERROR", "The chat message is invalid.");
  }
  const hasContext = Object.keys(context).some((key) => {
    const value = context[key];
    return Array.isArray(value) ? value.length > 0 : Boolean(value);
  });
  const system = `${SAFETY_BASE}
You answer wellness questions and explain how to use the website modules (Home, AI Nutrition, Diet Planner, Healthy Living, Seasonal Wellness, Activity Tracker, Smart Reminders, AI Assistant, Dashboard, Profile).
When user context is supplied, use only what is relevant and do not repeat private details unnecessarily. Do not invent user data or measurements.
If the user asks "what should I eat now?", consider their preference, allergies, recent meals, today's plan and the time. Give a practical option, not a rigid prescription.
If a question is outside wellness (for example legal or financial advice), say it is outside your scope.
${localizedInstruction(language)}`;
  const prompt = hasContext ? `Relevant user context (provided by the app, may be incomplete):
${JSON.stringify(context)}

User message: ${message}` : `User message: ${message}`;
  const reply = await generateContent([{ text: prompt }], system, { json: false, temperature: 0.6, maxOutputTokens: 1400 });
  const cleaned = reply.trim().slice(0, 8e3);
  if (!cleaned) throw new ApiError(502, "AI_EMPTY_RESPONSE", "The assistant returned an empty reply. Please try again.");
  return { reply: cleaned, contextUsed: hasContext };
}

// src/data/foods.ts
var FOOD_SOURCE_NOTE = "Approximate values compiled from ICMR\u2013NIN dietary guidance, Indian food composition tables and USDA FoodData Central. Actual values vary with recipe, ingredients and portion.";
var FOODS = [
  {
    id: "idli",
    name: "Idli",
    localNames: { hi: "\u0907\u0921\u0932\u0940", kn: "\u0C87\u0CA1\u0CCD\u0CB2\u0CBF" },
    aliases: ["rice cake", "steamed idli"],
    category: "breakfast",
    diet: "vegan",
    per100g: { kcal: 145, protein: 4.5, carbs: 27, fat: 1.4, fibre: 1.8, iron: 0.8, calcium: 20, sodium: 280 },
    defaultPortionGrams: 80,
    portions: [
      { label: "1 idli (40 g)", grams: 40 },
      { label: "2 idli (80 g)", grams: 80 },
      { label: "3 idli (120 g)", grams: 120 }
    ],
    allergens: [],
    tags: ["steamed", "fermented", "south indian"],
    note: "Sodium varies with the amount of salt and chutney served alongside."
  },
  {
    id: "dosa",
    name: "Plain dosa",
    localNames: { hi: "\u0921\u094B\u0938\u093E", kn: "\u0CA6\u0CCB\u0CB8\u0CC6" },
    aliases: ["dosa", "sada dosa"],
    category: "breakfast",
    diet: "vegan",
    per100g: { kcal: 168, protein: 4.5, carbs: 27, fat: 5, fibre: 1.6, iron: 1.1, sodium: 300 },
    defaultPortionGrams: 90,
    portions: [
      { label: "1 small dosa (60 g)", grams: 60 },
      { label: "1 regular dosa (90 g)", grams: 90 },
      { label: "1 large dosa (130 g)", grams: 130 }
    ],
    allergens: [],
    tags: ["fermented", "south indian", "griddle"],
    note: "Oil used for cooking changes the fat content considerably."
  },
  {
    id: "masala-dosa",
    name: "Masala dosa",
    localNames: { hi: "\u092E\u0938\u093E\u0932\u093E \u0921\u094B\u0938\u093E", kn: "\u0CAE\u0CB8\u0CBE\u0CB2\u0CC6 \u0CA6\u0CCB\u0CB8\u0CC6" },
    aliases: ["masala dosai"],
    category: "breakfast",
    diet: "vegetarian",
    per100g: { kcal: 176, protein: 4.2, carbs: 27, fat: 6, fibre: 2, iron: 1.2, sodium: 330 },
    defaultPortionGrams: 150,
    portions: [
      { label: "1 small (110 g)", grams: 110 },
      { label: "1 regular (150 g)", grams: 150 }
    ],
    allergens: [],
    tags: ["south indian", "potato filling"]
  },
  {
    id: "roti",
    name: "Whole-wheat roti / chapati",
    localNames: { hi: "\u0930\u094B\u091F\u0940 / \u091A\u092A\u093E\u0924\u0940", kn: "\u0CB0\u0CCA\u0C9F\u0CCD\u0C9F\u0CBF / \u0C9A\u0CAA\u0CBE\u0CA4\u0CBF" },
    aliases: ["chapati", "phulka", "flatbread"],
    category: "main",
    diet: "vegetarian",
    per100g: { kcal: 282, protein: 8.7, carbs: 46, fat: 6.5, fibre: 5.2, iron: 3.2, calcium: 30, sodium: 250 },
    defaultPortionGrams: 35,
    portions: [
      { label: "1 small roti (30 g)", grams: 30 },
      { label: "1 medium roti (35 g)", grams: 35 },
      { label: "2 rotis (70 g)", grams: 70 },
      { label: "3 rotis (105 g)", grams: 105 }
    ],
    allergens: ["gluten"],
    tags: ["whole grain", "north indian"],
    note: "Ghee or oil brushed on top adds fat and energy."
  },
  {
    id: "white-rice",
    name: "Cooked white rice",
    localNames: { hi: "\u0938\u092B\u0947\u0926 \u091A\u093E\u0935\u0932", kn: "\u0CAC\u0CBF\u0CB3\u0CBF \u0C85\u0CA8\u0CCD\u0CA8" },
    aliases: ["rice", "steamed rice", "chawal", "anna"],
    category: "main",
    diet: "vegan",
    per100g: { kcal: 130, protein: 2.7, carbs: 28, fat: 0.3, fibre: 0.4, iron: 0.2, sodium: 1 },
    defaultPortionGrams: 150,
    portions: [
      { label: "Small serving (100 g)", grams: 100 },
      { label: "1 bowl (150 g)", grams: 150 },
      { label: "Large serving (220 g)", grams: 220 }
    ],
    allergens: [],
    tags: ["staple", "cereal"]
  },
  {
    id: "brown-rice",
    name: "Cooked brown rice",
    localNames: { hi: "\u092C\u094D\u0930\u093E\u0909\u0928 \u0930\u093E\u0907\u0938", kn: "\u0C95\u0C82\u0CA6\u0CC1 \u0C85\u0C95\u0CCD\u0C95\u0CBF" },
    aliases: ["whole grain rice"],
    category: "main",
    diet: "vegan",
    per100g: { kcal: 123, protein: 2.7, carbs: 25.6, fat: 1, fibre: 1.6, iron: 0.5, sodium: 4 },
    defaultPortionGrams: 150,
    portions: [
      { label: "1 bowl (150 g)", grams: 150 },
      { label: "Large serving (220 g)", grams: 220 }
    ],
    allergens: [],
    tags: ["whole grain", "cereal"]
  },
  {
    id: "poha",
    name: "Vegetable poha",
    localNames: { hi: "\u092A\u094B\u0939\u093E", kn: "\u0C85\u0CB5\u0CB2\u0C95\u0CCD\u0C95\u0CBF" },
    aliases: ["flattened rice", "aval", "chivda"],
    category: "breakfast",
    diet: "vegan",
    per100g: { kcal: 130, protein: 3.2, carbs: 23, fat: 3, fibre: 1.8, iron: 1.2, sodium: 280 },
    defaultPortionGrams: 150,
    portions: [
      { label: "Small bowl (100 g)", grams: 100 },
      { label: "1 bowl (150 g)", grams: 150 }
    ],
    allergens: ["peanut"],
    tags: ["quick", "west indian"],
    note: "Often garnished with peanuts and sev; both add energy and allergens."
  },
  {
    id: "upma",
    name: "Rava upma",
    localNames: { hi: "\u0909\u092A\u092E\u093E", kn: "\u0C89\u0CAA\u0CCD\u0CAA\u0CBF\u0C9F\u0CCD\u0C9F\u0CC1" },
    aliases: ["upma", "uppittu", "semolina"],
    category: "breakfast",
    diet: "vegetarian",
    per100g: { kcal: 143, protein: 3.4, carbs: 22, fat: 4.6, fibre: 1.7, iron: 1, sodium: 290 },
    defaultPortionGrams: 150,
    portions: [
      { label: "Small bowl (100 g)", grams: 100 },
      { label: "1 bowl (150 g)", grams: 150 }
    ],
    allergens: ["gluten"],
    tags: ["semolina", "south indian"]
  },
  {
    id: "toor-dal",
    name: "Cooked toor dal",
    localNames: { hi: "\u0905\u0930\u0939\u0930 \u0926\u093E\u0932", kn: "\u0CA4\u0CCA\u0C97\u0CB0\u0CBF \u0CAC\u0CC7\u0CB3\u0CC6" },
    aliases: ["dal", "daal", "lentil curry", "sambar dal"],
    category: "side",
    diet: "vegan",
    per100g: { kcal: 116, protein: 7, carbs: 18, fat: 0.4, fibre: 4.5, iron: 1.5, calcium: 15, sodium: 240 },
    defaultPortionGrams: 150,
    portions: [
      { label: "Small bowl (100 g)", grams: 100 },
      { label: "1 bowl (150 g)", grams: 150 }
    ],
    allergens: [],
    tags: ["pulse", "protein", "staple"]
  },
  {
    id: "rajma",
    name: "Cooked rajma",
    localNames: { hi: "\u0930\u093E\u091C\u092E\u093E", kn: "\u0CB0\u0CBE\u0C9C\u0CCD\u0CAE\u0CBE" },
    aliases: ["kidney beans", "rajma curry"],
    category: "main",
    diet: "vegan",
    per100g: { kcal: 127, protein: 8.7, carbs: 22.8, fat: 0.5, fibre: 6.4, iron: 2.9, calcium: 28, sodium: 220 },
    defaultPortionGrams: 150,
    portions: [
      { label: "1 bowl (150 g)", grams: 150 },
      { label: "Large bowl (220 g)", grams: 220 }
    ],
    allergens: [],
    tags: ["pulse", "protein"]
  },
  {
    id: "chole",
    name: "Chickpea curry (chole)",
    localNames: { hi: "\u091B\u094B\u0932\u0947", kn: "\u0C95\u0CA1\u0CB2\u0CC6 \u0C95\u0CBE\u0CB3\u0CC1" },
    aliases: ["chana", "chickpeas", "chana masala"],
    category: "main",
    diet: "vegan",
    per100g: { kcal: 164, protein: 8.9, carbs: 27, fat: 2.6, fibre: 7.6, iron: 2.9, calcium: 45, sodium: 260 },
    defaultPortionGrams: 150,
    portions: [
      { label: "1 bowl (150 g)", grams: 150 },
      { label: "Large bowl (220 g)", grams: 220 }
    ],
    allergens: [],
    tags: ["pulse", "protein"]
  },
  {
    id: "sambar",
    name: "Sambar",
    localNames: { hi: "\u0938\u093E\u0902\u092C\u093E\u0930", kn: "\u0CB8\u0CBE\u0C82\u0CAC\u0CBE\u0CB0\u0CCD" },
    aliases: ["sambhar", "lentil vegetable stew"],
    category: "side",
    diet: "vegan",
    per100g: { kcal: 78, protein: 3.4, carbs: 11, fat: 2.4, fibre: 2.4, iron: 1.1, sodium: 280 },
    defaultPortionGrams: 150,
    portions: [
      { label: "1 small bowl (100 g)", grams: 100 },
      { label: "1 bowl (150 g)", grams: 150 }
    ],
    allergens: [],
    tags: ["south indian", "pulse"]
  },
  {
    id: "rasam",
    name: "Rasam",
    localNames: { hi: "\u0930\u0938\u092E", kn: "\u0CB0\u0CB8\u0C82" },
    aliases: ["tomato rasam", "saaru"],
    category: "side",
    diet: "vegan",
    per100g: { kcal: 36, protein: 1.2, carbs: 5.5, fat: 1.1, fibre: 1, iron: 0.6, sodium: 260 },
    defaultPortionGrams: 150,
    portions: [{ label: "1 bowl (150 g)", grams: 150 }],
    allergens: [],
    tags: ["south indian", "light"]
  },
  {
    id: "curd",
    name: "Plain curd / yogurt",
    localNames: { hi: "\u0926\u0939\u0940", kn: "\u0CAE\u0CCA\u0CB8\u0CB0\u0CC1" },
    aliases: ["yogurt", "dahi", "thayir"],
    category: "dairy",
    diet: "vegetarian",
    per100g: { kcal: 98, protein: 3.4, carbs: 4.7, fat: 4.3, fibre: 0, calcium: 120, sodium: 45 },
    defaultPortionGrams: 150,
    portions: [
      { label: "1 small bowl (100 g)", grams: 100 },
      { label: "1 bowl (150 g)", grams: 150 }
    ],
    allergens: ["milk"],
    tags: ["fermented", "probiotic", "protein"]
  },
  {
    id: "paneer",
    name: "Paneer",
    localNames: { hi: "\u092A\u0928\u0940\u0930", kn: "\u0CAA\u0CA8\u0CC0\u0CB0\u0CCD" },
    aliases: ["cottage cheese", "indian cheese"],
    category: "dairy",
    diet: "vegetarian",
    per100g: { kcal: 265, protein: 18, carbs: 3.4, fat: 20.8, fibre: 0, calcium: 208, sodium: 20 },
    defaultPortionGrams: 100,
    portions: [
      { label: "2 cubes (50 g)", grams: 50 },
      { label: "1 serving (100 g)", grams: 100 }
    ],
    allergens: ["milk"],
    tags: ["protein", "dairy"]
  },
  {
    id: "milk",
    name: "Full-fat milk",
    localNames: { hi: "\u0926\u0942\u0927", kn: "\u0CB9\u0CBE\u0CB2\u0CC1" },
    aliases: ["doodh", "haalu"],
    category: "dairy",
    diet: "vegetarian",
    per100g: { kcal: 62, protein: 3.2, carbs: 4.8, fat: 3.3, fibre: 0, calcium: 120, sodium: 44 },
    defaultPortionGrams: 200,
    portions: [
      { label: "1 cup (150 ml)", grams: 150 },
      { label: "1 glass (200 ml)", grams: 200 }
    ],
    allergens: ["milk"],
    tags: ["protein", "calcium", "dairy"]
  },
  {
    id: "boiled-egg",
    name: "Boiled egg",
    localNames: { hi: "\u0909\u092C\u0932\u093E \u0905\u0902\u0921\u093E", kn: "\u0CAC\u0CC7\u0CAF\u0CBF\u0CB8\u0CBF\u0CA6 \u0CAE\u0CCA\u0C9F\u0CCD\u0C9F\u0CC6" },
    aliases: ["egg", "anda"],
    category: "breakfast",
    diet: "eggetarian",
    per100g: { kcal: 155, protein: 13, carbs: 1.1, fat: 10.6, fibre: 0, iron: 1.2, calcium: 50, sodium: 124 },
    defaultPortionGrams: 50,
    portions: [
      { label: "1 egg (50 g)", grams: 50 },
      { label: "2 eggs (100 g)", grams: 100 }
    ],
    allergens: ["egg"],
    tags: ["protein", "quick"]
  },
  {
    id: "chicken-curry",
    name: "Chicken curry",
    localNames: { hi: "\u091A\u093F\u0915\u0928 \u0915\u0930\u0940", kn: "\u0C9A\u0CBF\u0C95\u0CA8\u0CCD \u0C95\u0CB0\u0CBF" },
    aliases: ["chicken", "murgh curry"],
    category: "main",
    diet: "non_vegetarian",
    per100g: { kcal: 170, protein: 14, carbs: 5, fat: 11, fibre: 0.5, iron: 1.3, sodium: 320 },
    defaultPortionGrams: 150,
    portions: [
      { label: "1 serving (120 g)", grams: 120 },
      { label: "1 bowl (150 g)", grams: 150 }
    ],
    allergens: [],
    tags: ["protein", "non vegetarian"],
    note: "Gravy recipes vary greatly in oil and salt."
  },
  {
    id: "fish-curry",
    name: "Fish curry",
    localNames: { hi: "\u092E\u091B\u0932\u0940 \u0915\u0930\u0940", kn: "\u0CAE\u0CC0\u0CA8\u0CC1 \u0C95\u0CB0\u0CBF" },
    aliases: ["fish", "machli"],
    category: "main",
    diet: "non_vegetarian",
    per100g: { kcal: 140, protein: 15, carbs: 4, fat: 7, fibre: 0.4, iron: 0.8, calcium: 80, sodium: 300 },
    defaultPortionGrams: 150,
    portions: [
      { label: "1 serving (120 g)", grams: 120 },
      { label: "1 bowl (150 g)", grams: 150 }
    ],
    allergens: ["fish"],
    tags: ["protein", "non vegetarian"]
  },
  {
    id: "mixed-veg",
    name: "Mixed vegetable sabzi",
    localNames: { hi: "\u092E\u093F\u0915\u094D\u0938 \u0938\u092C\u094D\u091C\u0940", kn: "\u0CAE\u0CBF\u0CB6\u0CCD\u0CB0 \u0CA4\u0CB0\u0C95\u0CBE\u0CB0\u0CBF \u0CAA\u0CB2\u0CCD\u0CAF" },
    aliases: ["sabzi", "vegetable curry", "veg curry"],
    category: "side",
    diet: "vegan",
    per100g: { kcal: 90, protein: 2.5, carbs: 8, fat: 5.5, fibre: 3, iron: 1.2, calcium: 40, vitaminC: 18, sodium: 240 },
    defaultPortionGrams: 150,
    portions: [
      { label: "1 small bowl (100 g)", grams: 100 },
      { label: "1 bowl (150 g)", grams: 150 }
    ],
    allergens: [],
    tags: ["vegetables", "fibre"]
  },
  {
    id: "palak-paneer",
    name: "Palak paneer",
    localNames: { hi: "\u092A\u093E\u0932\u0915 \u092A\u0928\u0940\u0930", kn: "\u0CAA\u0CBE\u0CB2\u0C95\u0CCD \u0CAA\u0CA8\u0CC0\u0CB0\u0CCD" },
    aliases: ["spinach paneer"],
    category: "main",
    diet: "vegetarian",
    per100g: { kcal: 180, protein: 9, carbs: 5, fat: 14, fibre: 2.2, iron: 2.2, calcium: 220, sodium: 280 },
    defaultPortionGrams: 150,
    portions: [
      { label: "1 serving (120 g)", grams: 120 },
      { label: "1 bowl (150 g)", grams: 150 }
    ],
    allergens: ["milk"],
    tags: ["protein", "vegetables"]
  },
  {
    id: "veg-biryani",
    name: "Vegetable biryani",
    localNames: { hi: "\u0935\u0947\u091C \u092C\u093F\u0930\u092F\u093E\u0928\u0940", kn: "\u0CA4\u0CB0\u0C95\u0CBE\u0CB0\u0CBF \u0CAC\u0CBF\u0CB0\u0CBF\u0CAF\u0CBE\u0CA8\u0CBF" },
    aliases: ["biryani", "pulao"],
    category: "main",
    diet: "vegetarian",
    per100g: { kcal: 180, protein: 5, carbs: 25, fat: 6, fibre: 2, iron: 1.1, sodium: 330 },
    defaultPortionGrams: 200,
    portions: [
      { label: "1 plate (200 g)", grams: 200 },
      { label: "Large plate (300 g)", grams: 300 }
    ],
    allergens: [],
    tags: ["rice", "festive"]
  },
  {
    id: "veg-pulao",
    name: "Vegetable pulao",
    localNames: { hi: "\u0935\u0947\u091C \u092A\u0941\u0932\u093E\u0935", kn: "\u0CA4\u0CB0\u0C95\u0CBE\u0CB0\u0CBF \u0CAA\u0CC1\u0CB2\u0CBE\u0CB5\u0CCD" },
    aliases: ["pulao", "pilaf"],
    category: "main",
    diet: "vegetarian",
    per100g: { kcal: 160, protein: 4, carbs: 24, fat: 5, fibre: 1.8, iron: 1, sodium: 300 },
    defaultPortionGrams: 180,
    portions: [
      { label: "1 bowl (150 g)", grams: 150 },
      { label: "1 plate (200 g)", grams: 200 }
    ],
    allergens: [],
    tags: ["rice"]
  },
  {
    id: "khichdi",
    name: "Moong dal khichdi",
    localNames: { hi: "\u0916\u093F\u091A\u0921\u093C\u0940", kn: "\u0CB9\u0CC1\u0C97\u0CCD\u0C97\u0CBF" },
    aliases: ["khichdi", "khichuri", "huggi"],
    category: "main",
    diet: "vegetarian",
    per100g: { kcal: 120, protein: 4, carbs: 19, fat: 3, fibre: 2.2, iron: 1, sodium: 250 },
    defaultPortionGrams: 200,
    portions: [
      { label: "1 bowl (150 g)", grams: 150 },
      { label: "1 plate (200 g)", grams: 200 }
    ],
    allergens: [],
    tags: ["comfort", "one pot", "pulse"]
  },
  {
    id: "oats",
    name: "Cooked oats (in water)",
    localNames: { hi: "\u0913\u091F\u094D\u0938", kn: "\u0C93\u0C9F\u0CCD\u0CB8\u0CCD" },
    aliases: ["oatmeal", "porridge"],
    category: "breakfast",
    diet: "vegan",
    per100g: { kcal: 71, protein: 2.5, carbs: 12, fat: 1.5, fibre: 1.7, iron: 0.9, sodium: 2 },
    defaultPortionGrams: 200,
    portions: [
      { label: "1 small bowl (150 g)", grams: 150 },
      { label: "1 bowl (200 g)", grams: 200 }
    ],
    allergens: ["gluten"],
    tags: ["whole grain", "breakfast"],
    note: "Values are for oats cooked in water. Milk, nuts and fruit add nutrients."
  },
  {
    id: "besan-chilla",
    name: "Besan chilla",
    localNames: { hi: "\u092C\u0947\u0938\u0928 \u091A\u0940\u0932\u093E", kn: "\u0C95\u0CA1\u0CB2\u0CC6 \u0CB9\u0CBF\u0C9F\u0CCD\u0C9F\u0CBF\u0CA8 \u0C9A\u0CBF\u0CB2\u0CCD\u0CB2\u0CBE" },
    aliases: ["chilla", "gram flour pancake"],
    category: "breakfast",
    diet: "vegan",
    per100g: { kcal: 190, protein: 8, carbs: 20, fat: 8, fibre: 3, iron: 2, sodium: 260 },
    defaultPortionGrams: 80,
    portions: [
      { label: "1 chilla (80 g)", grams: 80 },
      { label: "2 chilla (160 g)", grams: 160 }
    ],
    allergens: [],
    tags: ["protein", "quick"]
  },
  {
    id: "ragi-mudde",
    name: "Ragi mudde",
    localNames: { hi: "\u0930\u093E\u0917\u0940 \u092E\u0941\u0926\u094D\u0926\u0947", kn: "\u0CB0\u0CBE\u0C97\u0CBF \u0CAE\u0CC1\u0CA6\u0CCD\u0CA6\u0CC6" },
    aliases: ["finger millet ball", "ragi ball"],
    category: "main",
    diet: "vegan",
    per100g: { kcal: 160, protein: 3, carbs: 34, fat: 1, fibre: 3.2, iron: 2.3, calcium: 120, sodium: 30 },
    defaultPortionGrams: 150,
    portions: [
      { label: "1 small ball (100 g)", grams: 100 },
      { label: "1 ball (150 g)", grams: 150 }
    ],
    allergens: [],
    tags: ["millet", "calcium", "karnataka"]
  },
  {
    id: "banana",
    name: "Banana",
    localNames: { hi: "\u0915\u0947\u0932\u093E", kn: "\u0CAC\u0CBE\u0CB3\u0CC6\u0CB9\u0CA3\u0CCD\u0CA3\u0CC1" },
    aliases: ["kela", "balehannu"],
    category: "fruit",
    diet: "vegan",
    per100g: { kcal: 89, protein: 1.1, carbs: 22.8, fat: 0.3, fibre: 2.6, iron: 0.3, calcium: 5, vitaminC: 8.7, sodium: 1 },
    defaultPortionGrams: 118,
    portions: [
      { label: "1 small (90 g)", grams: 90 },
      { label: "1 medium (118 g)", grams: 118 },
      { label: "1 large (140 g)", grams: 140 }
    ],
    allergens: [],
    tags: ["fruit", "potassium"]
  },
  {
    id: "apple",
    name: "Apple",
    localNames: { hi: "\u0938\u0947\u092C", kn: "\u0CB8\u0CC7\u0CAC\u0CC1" },
    aliases: ["seb", "sebu"],
    category: "fruit",
    diet: "vegan",
    per100g: { kcal: 52, protein: 0.3, carbs: 13.8, fat: 0.2, fibre: 2.4, calcium: 6, vitaminC: 4.6, sodium: 1 },
    defaultPortionGrams: 180,
    portions: [
      { label: "1 small (130 g)", grams: 130 },
      { label: "1 medium (180 g)", grams: 180 }
    ],
    allergens: [],
    tags: ["fruit", "fibre"]
  },
  {
    id: "orange",
    name: "Orange",
    localNames: { hi: "\u0938\u0902\u0924\u0930\u093E", kn: "\u0C95\u0CBF\u0CA4\u0CCD\u0CA4\u0CB3\u0CC6" },
    aliases: ["santra", "mosambi"],
    category: "fruit",
    diet: "vegan",
    per100g: { kcal: 47, protein: 0.9, carbs: 11.8, fat: 0.1, fibre: 2.4, calcium: 40, vitaminC: 53, sodium: 0 },
    defaultPortionGrams: 140,
    portions: [{ label: "1 medium (140 g)", grams: 140 }],
    allergens: [],
    tags: ["fruit", "vitamin c"]
  },
  {
    id: "guava",
    name: "Guava",
    localNames: { hi: "\u0905\u092E\u0930\u0942\u0926", kn: "\u0CB8\u0CC0\u0CAC\u0CC6 \u0CB9\u0CA3\u0CCD\u0CA3\u0CC1" },
    aliases: ["amrud", "peru"],
    category: "fruit",
    diet: "vegan",
    per100g: { kcal: 68, protein: 2.6, carbs: 14.3, fat: 0.9, fibre: 5.4, iron: 0.3, calcium: 18, vitaminC: 228, sodium: 2 },
    defaultPortionGrams: 100,
    portions: [{ label: "1 medium (100 g)", grams: 100 }],
    allergens: [],
    tags: ["fruit", "vitamin c", "fibre"]
  },
  {
    id: "papaya",
    name: "Papaya",
    localNames: { hi: "\u092A\u092A\u0940\u0924\u093E", kn: "\u0CAA\u0CAA\u0CCD\u0CAA\u0CBE\u0CAF\u0CBF" },
    aliases: ["papita", "parangi"],
    category: "fruit",
    diet: "vegan",
    per100g: { kcal: 43, protein: 0.5, carbs: 10.8, fat: 0.3, fibre: 1.7, calcium: 20, vitaminC: 60.9, sodium: 8 },
    defaultPortionGrams: 140,
    portions: [
      { label: "1 cup pieces (140 g)", grams: 140 },
      { label: "1 bowl (200 g)", grams: 200 }
    ],
    allergens: [],
    tags: ["fruit", "digestion"]
  },
  {
    id: "mango",
    name: "Mango",
    localNames: { hi: "\u0906\u092E", kn: "\u0CAE\u0CBE\u0CB5\u0CC1" },
    aliases: ["aam", "maavinahannu"],
    category: "fruit",
    diet: "vegan",
    per100g: { kcal: 60, protein: 0.8, carbs: 15, fat: 0.4, fibre: 1.6, calcium: 11, vitaminC: 36.4, sodium: 1 },
    defaultPortionGrams: 200,
    portions: [{ label: "1 medium (200 g)", grams: 200 }],
    allergens: [],
    tags: ["fruit", "seasonal"]
  },
  {
    id: "almonds",
    name: "Almonds",
    localNames: { hi: "\u092C\u093E\u0926\u093E\u092E", kn: "\u0CAC\u0CBE\u0CA6\u0CBE\u0CAE\u0CBF" },
    aliases: ["badam"],
    category: "nut",
    diet: "vegan",
    per100g: { kcal: 579, protein: 21.2, carbs: 21.6, fat: 49.9, fibre: 12.5, iron: 3.7, calcium: 269, sodium: 1 },
    defaultPortionGrams: 12,
    portions: [
      { label: "5 almonds (6 g)", grams: 6 },
      { label: "10 almonds (12 g)", grams: 12 }
    ],
    allergens: ["tree nuts"],
    tags: ["nuts", "healthy fats"]
  },
  {
    id: "walnuts",
    name: "Walnuts",
    localNames: { hi: "\u0905\u0916\u0930\u094B\u091F", kn: "\u0CB5\u0CBE\u0CB2\u0CCD\u0CA8\u0C9F\u0CCD" },
    aliases: ["akhrot"],
    category: "nut",
    diet: "vegan",
    per100g: { kcal: 654, protein: 15.2, carbs: 13.7, fat: 65.2, fibre: 6.7, iron: 2.9, calcium: 98, sodium: 2 },
    defaultPortionGrams: 16,
    portions: [{ label: "4 halves (16 g)", grams: 16 }],
    allergens: ["tree nuts"],
    tags: ["nuts", "omega 3"]
  },
  {
    id: "peanuts",
    name: "Roasted peanuts",
    localNames: { hi: "\u092E\u0942\u0902\u0917\u092B\u0932\u0940", kn: "\u0CB6\u0CC7\u0C82\u0C97\u0CBE\u0CAC\u0CC0\u0C9C" },
    aliases: ["groundnut", "moongphali"],
    category: "nut",
    diet: "vegan",
    per100g: { kcal: 587, protein: 24.4, carbs: 21, fat: 49.7, fibre: 8.5, iron: 2.3, calcium: 54, sodium: 6 },
    defaultPortionGrams: 30,
    portions: [
      { label: "Handful (30 g)", grams: 30 },
      { label: "Small handful (15 g)", grams: 15 }
    ],
    allergens: ["peanut"],
    tags: ["nuts", "protein"]
  },
  {
    id: "sprouts",
    name: "Moong bean sprouts",
    localNames: { hi: "\u0905\u0902\u0915\u0941\u0930\u093F\u0924 \u092E\u0942\u0902\u0917", kn: "\u0CAE\u0CCA\u0CB3\u0C95\u0CC6 \u0CB9\u0CC6\u0CB8\u0CB0\u0CC1" },
    aliases: ["sprouts", "sprouted moong"],
    category: "snack",
    diet: "vegan",
    per100g: { kcal: 100, protein: 7, carbs: 15, fat: 0.5, fibre: 3.2, iron: 1.9, calcium: 25, vitaminC: 10, sodium: 30 },
    defaultPortionGrams: 100,
    portions: [{ label: "1 bowl (100 g)", grams: 100 }],
    allergens: [],
    tags: ["protein", "fibre", "snack"]
  },
  {
    id: "cucumber-salad",
    name: "Cucumber salad",
    localNames: { hi: "\u0916\u0940\u0930\u093E \u0938\u0932\u093E\u0926", kn: "\u0CB8\u0CCC\u0CA4\u0CC6\u0C95\u0CBE\u0CAF\u0CBF \u0CB8\u0CB2\u0CBE\u0CA1\u0CCD" },
    aliases: ["salad", "kheera"],
    category: "side",
    diet: "vegan",
    per100g: { kcal: 30, protein: 1, carbs: 4, fat: 0.2, fibre: 1.5, calcium: 20, vitaminC: 5, sodium: 60 },
    defaultPortionGrams: 150,
    portions: [{ label: "1 bowl (150 g)", grams: 150 }],
    allergens: [],
    tags: ["vegetables", "hydration"]
  },
  {
    id: "buttermilk",
    name: "Buttermilk (chaas)",
    localNames: { hi: "\u091B\u093E\u091B", kn: "\u0CAE\u0C9C\u0CCD\u0C9C\u0CBF\u0C97\u0CC6" },
    aliases: ["chaas", "majjige", "lassi without sugar"],
    category: "beverage",
    diet: "vegetarian",
    per100g: { kcal: 40, protein: 3.3, carbs: 4.8, fat: 0.9, fibre: 0, calcium: 115, sodium: 105 },
    defaultPortionGrams: 200,
    portions: [{ label: "1 glass (200 ml)", grams: 200 }],
    allergens: ["milk"],
    tags: ["hydration", "probiotic", "summer"]
  },
  {
    id: "tea",
    name: "Milk tea with sugar",
    localNames: { hi: "\u0926\u0942\u0927 \u0935\u093E\u0932\u0940 \u091A\u093E\u092F", kn: "\u0CB9\u0CBE\u0CB2\u0CBF\u0CA8 \u0C9A\u0CB9\u0CBE" },
    aliases: ["chai", "tea"],
    category: "beverage",
    diet: "vegetarian",
    per100g: { kcal: 60, protein: 1.5, carbs: 9, fat: 1.8, fibre: 0, calcium: 50, sodium: 20 },
    defaultPortionGrams: 150,
    portions: [
      { label: "1 cup (100 ml)", grams: 100 },
      { label: "1 cup (150 ml)", grams: 150 }
    ],
    allergens: ["milk"],
    tags: ["beverage"],
    note: "Sugar and milk quantity vary greatly. Values assume 2 tsp sugar per cup."
  },
  {
    id: "coffee",
    name: "Coffee with milk (no sugar)",
    localNames: { hi: "\u0926\u0942\u0927 \u0915\u0949\u092B\u0940", kn: "\u0CB9\u0CBE\u0CB2\u0CBF\u0CA8 \u0C95\u0CBE\u0CAB\u0CBF" },
    aliases: ["filter coffee", "kaapi"],
    category: "beverage",
    diet: "vegetarian",
    per100g: { kcal: 35, protein: 1.8, carbs: 3.5, fat: 1.5, fibre: 0, calcium: 55, sodium: 25 },
    defaultPortionGrams: 150,
    portions: [{ label: "1 cup (150 ml)", grams: 150 }],
    allergens: ["milk"],
    tags: ["beverage"]
  },
  {
    id: "coconut-water",
    name: "Coconut water",
    localNames: { hi: "\u0928\u093E\u0930\u093F\u092F\u0932 \u092A\u093E\u0928\u0940", kn: "\u0C8E\u0CB3\u0CA8\u0CC0\u0CB0\u0CBF\u0CA8 \u0CA8\u0CC0\u0CB0\u0CC1" },
    aliases: ["tender coconut", "elaneeru"],
    category: "beverage",
    diet: "vegan",
    per100g: { kcal: 19, protein: 0.7, carbs: 3.7, fat: 0.2, fibre: 1.1, calcium: 24, vitaminC: 2.4, sodium: 105 },
    defaultPortionGrams: 200,
    portions: [{ label: "1 glass (200 ml)", grams: 200 }],
    allergens: [],
    tags: ["hydration", "summer", "electrolytes"]
  },
  {
    id: "ghee",
    name: "Ghee",
    localNames: { hi: "\u0918\u0940", kn: "\u0CA4\u0CC1\u0CAA\u0CCD\u0CAA" },
    aliases: ["clarified butter"],
    category: "side",
    diet: "vegetarian",
    per100g: { kcal: 900, protein: 0, carbs: 0, fat: 100, fibre: 0, calcium: 0, sodium: 2 },
    defaultPortionGrams: 5,
    portions: [
      { label: "1 tsp (5 g)", grams: 5 },
      { label: "1 tbsp (14 g)", grams: 14 }
    ],
    allergens: ["milk"],
    tags: ["fat", "cooking"]
  },
  {
    id: "coconut-chutney",
    name: "Coconut chutney",
    localNames: { hi: "\u0928\u093E\u0930\u093F\u092F\u0932 \u091A\u091F\u0928\u0940", kn: "\u0CA4\u0CC6\u0C82\u0C97\u0CBF\u0CA8 \u0C9A\u0C9F\u0CCD\u0CA8\u0CBF" },
    aliases: ["chutney", "kai chutney"],
    category: "side",
    diet: "vegan",
    per100g: { kcal: 200, protein: 3, carbs: 8, fat: 17, fibre: 4, iron: 1.2, calcium: 20, sodium: 300 },
    defaultPortionGrams: 30,
    portions: [{ label: "2 tbsp (30 g)", grams: 30 }],
    allergens: [],
    tags: ["condiment", "south indian"]
  },
  {
    id: "spinach",
    name: "Cooked spinach",
    localNames: { hi: "\u092A\u093E\u0932\u0915", kn: "\u0CAA\u0CBE\u0CB2\u0C95\u0CCD \u0CB8\u0CCA\u0CAA\u0CCD\u0CAA\u0CC1" },
    aliases: ["palak", "greens"],
    category: "side",
    diet: "vegan",
    per100g: { kcal: 23, protein: 2.9, carbs: 3.6, fat: 0.4, fibre: 2.2, iron: 2.7, calcium: 99, vitaminC: 9.8, sodium: 79 },
    defaultPortionGrams: 100,
    portions: [{ label: "1 bowl (100 g)", grams: 100 }],
    allergens: [],
    tags: ["vegetables", "iron", "greens"]
  },
  {
    id: "tofu",
    name: "Tofu",
    localNames: { hi: "\u091F\u094B\u092B\u0942", kn: "\u0C9F\u0CCB\u0CAB\u0CC1" },
    aliases: ["soy paneer"],
    category: "main",
    diet: "vegan",
    per100g: { kcal: 76, protein: 8, carbs: 1.9, fat: 4.8, fibre: 0.3, iron: 5.4, calcium: 350, sodium: 7 },
    defaultPortionGrams: 100,
    portions: [{ label: "1 serving (100 g)", grams: 100 }],
    allergens: ["soy"],
    tags: ["protein", "plant based"]
  },
  {
    id: "soya-chunks",
    name: "Cooked soya chunks",
    localNames: { hi: "\u0938\u094B\u092F\u093E \u091A\u0902\u0915\u094D\u0938", kn: "\u0CB8\u0CCB\u0CAF\u0CBE \u0C9A\u0C82\u0C95\u0CCD\u0CB8\u0CCD" },
    aliases: ["soya", "meal maker"],
    category: "main",
    diet: "vegan",
    per100g: { kcal: 105, protein: 12, carbs: 8, fat: 1, fibre: 4, iron: 3.5, calcium: 90, sodium: 210 },
    defaultPortionGrams: 100,
    portions: [{ label: "1 bowl (100 g)", grams: 100 }],
    allergens: ["soy"],
    tags: ["protein", "plant based"]
  },
  {
    id: "boiled-potato",
    name: "Boiled potato",
    localNames: { hi: "\u0909\u092C\u0932\u093E \u0906\u0932\u0942", kn: "\u0CAC\u0CC7\u0CAF\u0CBF\u0CB8\u0CBF\u0CA6 \u0C86\u0CB2\u0CC2\u0C97\u0CA1\u0CCD\u0CA1\u0CC6" },
    aliases: ["potato", "aloo"],
    category: "side",
    diet: "vegan",
    per100g: { kcal: 87, protein: 1.9, carbs: 20, fat: 0.1, fibre: 1.8, iron: 0.5, calcium: 8, vitaminC: 13, sodium: 4 },
    defaultPortionGrams: 100,
    portions: [{ label: "1 medium (100 g)", grams: 100 }],
    allergens: [],
    tags: ["vegetables"]
  },
  {
    id: "sweet-potato",
    name: "Sweet potato",
    localNames: { hi: "\u0936\u0915\u0930\u0915\u0902\u0926", kn: "\u0C97\u0CC6\u0CA3\u0CB8\u0CC1" },
    aliases: ["shakarkandi", "genasu"],
    category: "side",
    diet: "vegan",
    per100g: { kcal: 86, protein: 1.6, carbs: 20, fat: 0.1, fibre: 3, iron: 0.6, calcium: 30, vitaminC: 2.4, sodium: 55 },
    defaultPortionGrams: 150,
    portions: [{ label: "1 medium (150 g)", grams: 150 }],
    allergens: [],
    tags: ["vegetables", "fibre"]
  }
];
var FOOD_BY_ID = new Map(FOODS.map((food) => [food.id, food]));

// src/services/nutrition.ts
var GENERIC_TOKENS = /* @__PURE__ */ new Set([
  "with",
  "and",
  "the",
  "a",
  "an",
  "of",
  "in",
  "on",
  "cooked",
  "plain",
  "fresh",
  "homemade",
  "home",
  "made",
  "served",
  "bowl",
  "plate",
  "piece",
  "pieces",
  "cup",
  "glass",
  "curry",
  "dish"
]);
function normalizeText(value) {
  return value.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}
function tokens(value) {
  return normalizeText(value).split(" ").filter((token) => token.length > 1 && !GENERIC_TOKENS.has(token));
}
function scoreAgainst(query, candidate) {
  const q = normalizeText(query);
  const c = normalizeText(candidate);
  if (!q || !c) return 0;
  if (q === c) return 1;
  if (q.includes(c) && c.length >= 4) return 0.9;
  if (c.includes(q) && q.length >= 4 && q.length / c.length > 0.5) return 0.8;
  const qTokens = new Set(tokens(q));
  const cTokens = tokens(c);
  if (qTokens.size === 0 || cTokens.length === 0) return 0;
  let found = 0;
  for (const token of cTokens) {
    if (qTokens.has(token)) found += 1;
  }
  if ([...qTokens].every((token) => cTokens.includes(token))) {
    return qTokens.size === cTokens.length ? 0.9 : 0.8;
  }
  const coverage = found / cTokens.length;
  if (coverage === 1 && cTokens.length >= 1) return 0.78;
  return coverage * 0.7;
}
function matchFoodName(name) {
  let best = null;
  for (const food of FOODS) {
    const candidates2 = [food.name, ...food.aliases ?? [], food.localNames?.hi ?? "", food.localNames?.kn ?? ""];
    for (const candidate of candidates2) {
      const score = scoreAgainst(name, candidate);
      if (score > (best?.score ?? 0)) best = { food, score };
    }
  }
  if (!best || best.score < 0.52) return null;
  return best;
}
function searchFoods(query, options = {}) {
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 50);
  const filtered = options.diet ? FOODS.filter((food) => food.diet === options.diet || options.diet === "vegetarian" && food.diet === "vegan") : FOODS;
  if (!query.trim()) return filtered.slice(0, limit);
  const scored = filtered.map((food) => {
    const candidates2 = [food.name, ...food.aliases ?? [], food.localNames?.hi ?? "", food.localNames?.kn ?? "", food.category];
    const score = Math.max(...candidates2.map((candidate) => scoreAgainst(query, candidate)));
    return { food, score };
  }).filter((entry) => entry.score >= 0.35).sort((a, b) => b.score - a.score || a.food.name.length - b.food.name.length);
  return scored.slice(0, limit).map((entry) => entry.food);
}
function getFood(id) {
  return FOOD_BY_ID.get(id);
}
var round = (value, decimals = 1) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};
function scaleNutrients(per100g, grams) {
  const factor = grams / 100;
  const result = {
    kcal: round(per100g.kcal * factor, 0),
    protein: round(per100g.protein * factor),
    carbs: round(per100g.carbs * factor),
    fat: round(per100g.fat * factor),
    fibre: round(per100g.fibre * factor)
  };
  if (per100g.iron != null) result.iron = round(per100g.iron * factor);
  if (per100g.calcium != null) result.calcium = round(per100g.calcium * factor);
  if (per100g.vitaminC != null) result.vitaminC = round(per100g.vitaminC * factor);
  if (per100g.sodium != null) result.sodium = round(per100g.sodium * factor, 0);
  return result;
}
var PORTION_MULTIPLIER = {
  small: 0.7,
  medium: 1,
  large: 1.4,
  unknown: 1
};
function enrichNamedFood(name, grams, portion = "unknown") {
  const match = matchFoodName(name);
  if (!match) {
    return {
      inputName: name,
      matchedFoodId: null,
      matchedFoodName: null,
      matchConfidence: "none",
      grams: null,
      nutrition: null,
      per100g: null,
      allergens: [],
      estimated: true,
      caveat: "No reliable match was found in the curated nutrition database, so nutrition numbers are intentionally not shown. You can enter the food manually or choose a similar database item."
    };
  }
  const estimatedGrams = grams && grams > 0 ? Math.round(grams) : Math.round(match.food.defaultPortionGrams * PORTION_MULTIPLIER[portion]);
  return {
    inputName: name,
    matchedFoodId: match.food.id,
    matchedFoodName: match.food.name,
    matchConfidence: match.score >= 0.85 ? "high" : match.score >= 0.65 ? "medium" : "low",
    grams: estimatedGrams,
    nutrition: scaleNutrients(match.food.per100g, estimatedGrams),
    per100g: match.food.per100g,
    allergens: match.food.allergens,
    estimated: true,
    caveat: "Nutrition is calculated from a curated database using an estimated portion. It is an approximation, not a laboratory measurement. Confirm the food and portion before saving."
  };
}

// src/services/productLookup.ts
var OFF_BASE = "https://world.openfoodfacts.org/api/v2/product";
function toNumber(value) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : null;
}
async function lookupBarcode(barcode) {
  if (!/^\d{8,14}$/.test(barcode)) {
    throw new ApiError(400, "INVALID_BARCODE", "A barcode must contain 8 to 14 digits.");
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9e3);
  try {
    const response = await fetch(
      `${OFF_BASE}/${barcode}.json?fields=product_name,brands,quantity,serving_size,image_url,ingredients_text,allergens,nutriments`,
      {
        signal: controller.signal,
        headers: {
          "User-Agent": "SvasthyaWellness/1.0 (educational wellness platform)",
          Accept: "application/json"
        }
      }
    );
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new ApiError(502, "OPEN_FOOD_FACTS_UNAVAILABLE", "The Open Food Facts service did not respond. Please try again or enter the label manually.");
    }
    const payload = await response.json();
    if (!payload.product || payload.status === 0) return null;
    const product = payload.product;
    const nutriments = product.nutriments ?? {};
    const hasNutrition = Object.keys(nutriments).length > 0;
    return {
      barcode,
      productName: typeof product.product_name === "string" && product.product_name.trim() ? product.product_name : null,
      brand: typeof product.brands === "string" && product.brands.trim() ? product.brands : null,
      quantity: typeof product.quantity === "string" ? product.quantity : null,
      servingSize: typeof product.serving_size === "string" ? product.serving_size : null,
      imageUrl: typeof product.image_url === "string" ? product.image_url : null,
      ingredientsText: typeof product.ingredients_text === "string" ? product.ingredients_text : null,
      allergens: typeof product.allergens === "string" ? product.allergens.split(",").map((entry) => entry.replace(/^en:/, "").trim()).filter(Boolean) : [],
      nutritionPer100g: hasNutrition ? {
        energyKcal: toNumber(nutriments["energy-kcal_100g"]),
        protein: toNumber(nutriments.proteins_100g),
        carbs: toNumber(nutriments.carbohydrates_100g),
        fat: toNumber(nutriments.fat_100g),
        sugar: toNumber(nutriments.sugars_100g),
        fibre: toNumber(nutriments.fiber_100g),
        sodium: toNumber(nutriments.sodium_100g != null ? Number(nutriments.sodium_100g) * 1e3 : null)
      } : null,
      source: `https://world.openfoodfacts.org/product/${barcode}`,
      note: "Data is crowd-sourced from Open Food Facts and may be incomplete or outdated. Always check the physical label."
    };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(502, "OPEN_FOOD_FACTS_UNAVAILABLE", "Could not reach Open Food Facts. Check the server connection and try again.");
  } finally {
    clearTimeout(timeout);
  }
}
async function searchUsda(query, apiKey) {
  const url = new URL("https://api.nal.usda.gov/fdc/v1/foods/search");
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("query", query);
  url.searchParams.set("pageSize", "10");
  url.searchParams.set("dataType", "Foundation,SR Legacy,Survey (FNDDS),Branded");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9e3);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!response.ok) {
      throw new ApiError(502, "USDA_UNAVAILABLE", "USDA FoodData Central did not respond. Please try again later.");
    }
    const payload = await response.json();
    return (payload.foods ?? []).map((food) => {
      const find = (...names) => {
        const nutrient = food.foodNutrients?.find(
          (entry) => names.some((name) => entry.nutrientName?.toLowerCase().includes(name))
        );
        return nutrient?.value != null ? Math.round(nutrient.value * 10) / 10 : null;
      };
      return {
        id: String(food.fdcId),
        name: food.description ?? "Unknown food",
        brand: food.brandOwner ?? null,
        dataType: food.dataType ?? null,
        per100g: {
          energyKcal: find("energy"),
          protein: find("protein"),
          carbs: find("carbohydrate"),
          fat: find("total lipid"),
          fibre: find("fiber"),
          sugar: find("sugars"),
          sodium: find("sodium")
        },
        source: `https://fdc.nal.usda.gov/fdc-app.html#/food-details/${food.fdcId}/nutrients`
      };
    });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(502, "USDA_UNAVAILABLE", "Could not reach USDA FoodData Central. Please try again later.");
  } finally {
    clearTimeout(timeout);
  }
}

// src/routes/nutrition.ts
var nutritionRouter = Router();
var ingredientsRouter = Router();
function readLanguage(value) {
  const parsed = languageSchema.safeParse(value);
  return parsed.success ? parsed.data : "en";
}
nutritionRouter.get("/foods", (req, res) => {
  const query = typeof req.query.q === "string" ? req.query.q : "";
  const diet = typeof req.query.diet === "string" ? req.query.diet : void 0;
  const limit = Number(req.query.limit) || 20;
  const foods = searchFoods(query, { limit, diet });
  res.json({ foods, total: foods.length, sourceNote: FOOD_SOURCE_NOTE });
});
nutritionRouter.get("/foods/search", (req, res) => {
  const query = typeof req.query.q === "string" ? req.query.q : "";
  const foods = searchFoods(query, { limit: 20 });
  res.json({ foods, total: foods.length, sourceNote: FOOD_SOURCE_NOTE });
});
nutritionRouter.get("/foods/:id", (req, res) => {
  const food = getFood(req.params.id);
  if (!food) throw new ApiError(404, "FOOD_NOT_FOUND", "That food is not in the curated database.");
  res.json({ food, sourceNote: FOOD_SOURCE_NOTE });
});
nutritionRouter.get("/barcode/:code", async (req, res) => {
  const product = await lookupBarcode(req.params.code);
  if (!product) {
    res.status(404).json({
      error: {
        code: "PRODUCT_NOT_FOUND",
        message: "This barcode was not found in Open Food Facts. You can photograph the label or enter the details manually."
      }
    });
    return;
  }
  res.json({ product });
});
nutritionRouter.get("/usda", async (req, res) => {
  const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (!query) throw new ApiError(400, "QUERY_REQUIRED", "Enter a food name to search USDA FoodData Central.");
  if (!env.usdaApiKey) {
    throw new ApiError(503, "USDA_NOT_CONFIGURED", "USDA FoodData Central is not configured. Add USDA_API_KEY to the server environment to enable it. The curated Indian food database still works.");
  }
  const foods = await searchUsda(query, env.usdaApiKey);
  res.json({ foods, source: "USDA FoodData Central" });
});
var estimateSchema = z2.object({
  name: z2.string().trim().min(1).max(120),
  grams: z2.number().min(1).max(3e3).optional(),
  portion: z2.enum(["small", "medium", "large", "unknown"]).optional()
});
nutritionRouter.post("/estimate", (req, res) => {
  const parsed = estimateSchema.safeParse(req.body);
  if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Provide a food name and an optional portion in grams.");
  const enriched = enrichNamedFood(parsed.data.name, parsed.data.grams, parsed.data.portion ?? "unknown");
  res.json({ estimate: enriched, sourceNote: FOOD_SOURCE_NOTE });
});
nutritionRouter.post("/analyze-image", requireAuth, aiLimiter, imageUpload, async (req, res) => {
  const image = requireImage(req);
  const language = readLanguage(req.body?.language);
  const note = typeof req.body?.notes === "string" ? req.body.notes.slice(0, 300) : "";
  const analysis = await analyzeFoodImage(image, language, note);
  const foods = analysis.foods.map((food) => {
    const enriched = enrichNamedFood(food.name, void 0, food.portionEstimate);
    return {
      ...food,
      match: {
        matchedFoodId: enriched.matchedFoodId,
        matchedFoodName: enriched.matchedFoodName,
        matchConfidence: enriched.matchConfidence,
        estimatedGrams: enriched.grams,
        nutrition: enriched.nutrition,
        allergens: enriched.allergens,
        caveat: enriched.caveat
      }
    };
  });
  res.json({
    analysis,
    foods,
    nutritionSourceNote: FOOD_SOURCE_NOTE,
    portionNote: "The AI estimates a portion category, not an exact weight. Nutrition below is calculated from the database and that estimate. Confirm the food and adjust grams before saving."
  });
});
nutritionRouter.post("/analyze-label", requireAuth, aiLimiter, imageUpload, async (req, res) => {
  const image = requireImage(req);
  const language = readLanguage(req.body?.language);
  const extraction = await analyzeLabel(image, language);
  res.json({ extraction, sourceNote: "Values were read from the uploaded label image. Always verify against the physical package." });
});
ingredientsRouter.post("/analyze", requireAuth, aiLimiter, imageUpload, async (req, res) => {
  const image = requireImage(req);
  const language = readLanguage(req.body?.language);
  const analysis = await analyzeIngredients(image, language);
  const ingredients = analysis.ingredients.map((ingredient) => {
    const match = matchFoodName(ingredient.name);
    const enriched = match ? enrichNamedFood(ingredient.name) : null;
    return {
      ...ingredient,
      databaseMatch: match ? { id: match.food.id, name: match.food.name, nutritionPer100g: match.food.per100g, allergens: match.food.allergens } : null,
      portionNutrition: enriched?.nutrition ?? null
    };
  });
  res.json({
    analysis: { ...analysis, ingredients },
    nutritionSourceNote: FOOD_SOURCE_NOTE
  });
});

// src/routes/diet.ts
import { Router as Router2 } from "express";

// src/middleware/validate.ts
function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Some of the submitted information is invalid.",
          details: result.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message
          }))
        }
      });
    }
    req.body = result.data;
    return next();
  };
}

// src/services/planEnricher.ts
function enrichDietPlan(plan) {
  const meals = plan.meals.map((meal) => {
    const items = meal.items.map((item) => {
      const enriched = enrichNamedFood(item.name, item.grams, "medium");
      return {
        name: item.name,
        quantity: item.quantity,
        ...item.grams != null ? { grams: item.grams } : {},
        nutrition: enriched.nutrition,
        matchedFoodId: enriched.matchedFoodId,
        matchedFoodName: enriched.matchedFoodName,
        estimatedGrams: enriched.grams,
        matchConfidence: enriched.matchConfidence,
        allergens: enriched.allergens,
        estimated: true,
        caveat: enriched.caveat,
        alternatives: item.alternatives.map((alternative) => {
          const alt = enrichNamedFood(alternative.name, alternative.grams, "medium");
          return {
            name: alternative.name,
            quantity: alternative.quantity,
            ...alternative.grams != null ? { grams: alternative.grams } : {},
            nutrition: alt.nutrition,
            matchedFoodId: alt.matchedFoodId,
            matchedFoodName: alt.matchedFoodName,
            estimatedGrams: alt.grams,
            matchConfidence: alt.matchConfidence
          };
        })
      };
    });
    const known = items.map((item) => item.nutrition);
    const mealTotals = known.every((item) => item === null) ? null : {
      kcal: known.reduce((sum, item) => sum + (item?.kcal ?? 0), 0),
      protein: Math.round(known.reduce((sum, item) => sum + (item?.protein ?? 0), 0) * 10) / 10,
      carbs: Math.round(known.reduce((sum, item) => sum + (item?.carbs ?? 0), 0) * 10) / 10,
      fat: Math.round(known.reduce((sum, item) => sum + (item?.fat ?? 0), 0) * 10) / 10,
      fibre: Math.round(known.reduce((sum, item) => sum + (item?.fibre ?? 0), 0) * 10) / 10
    };
    return { ...meal, items, mealTotals };
  });
  const dayTotals = meals.every((meal) => meal.mealTotals === null) ? null : {
    kcal: meals.reduce((sum, meal) => sum + (meal.mealTotals?.kcal ?? 0), 0),
    protein: Math.round(meals.reduce((sum, meal) => sum + (meal.mealTotals?.protein ?? 0), 0) * 10) / 10,
    carbs: Math.round(meals.reduce((sum, meal) => sum + (meal.mealTotals?.carbs ?? 0), 0) * 10) / 10,
    fat: Math.round(meals.reduce((sum, meal) => sum + (meal.mealTotals?.fat ?? 0), 0) * 10) / 10,
    fibre: Math.round(meals.reduce((sum, meal) => sum + (meal.mealTotals?.fibre ?? 0), 0) * 10) / 10
  };
  return {
    ...plan,
    meals,
    dayTotals,
    nutritionNote: "Nutrition values are calculated from a curated food composition database using the AI-suggested portions. They are estimates and may differ from the actual meal. Foods with no database match deliberately show no numbers."
  };
}

// src/routes/diet.ts
var dietRouter = Router2();
dietRouter.post("/generate", requireAuth, aiLimiter, validateBody(generateDietRequestSchema), async (req, res) => {
  const { preferences, onlyMeal } = req.body;
  const aiPlan = await generateDietPlan(preferences, onlyMeal);
  const plan = enrichDietPlan(aiPlan);
  res.json({
    plan,
    source: "ai",
    disclaimer: "This plan is a general educational suggestion generated with AI and calculated using a food composition database. It is not a prescribed diet. Adapt portions to your needs and seek qualified advice for medical conditions, pregnancy or allergies."
  });
});
dietRouter.post("/recover", requireAuth, aiLimiter, validateBody(recoveryRequestSchema), async (req, res) => {
  const recovery = await recoverMissedMeal(req.body);
  res.json({
    recovery,
    source: "ai",
    disclaimer: "Missing a meal is normal. This suggestion is general guidance, not a medical or dietetic prescription. Never skip other meals or over-exercise to compensate. Seek professional advice if you have a medical condition."
  });
});

// src/routes/assistant.ts
import { Router as Router3 } from "express";
var assistantRouter = Router3();
assistantRouter.post("/chat", requireAuth, aiLimiter, validateBody(chatRequestSchema), async (req, res) => {
  const { message, language, context } = req.body;
  const result = await assistantChat(message, language, context);
  res.json({
    ...result,
    language,
    disclaimer: "The assistant provides general wellness education, not medical advice. It cannot diagnose conditions or prescribe treatment."
  });
});

// src/routes/wellness.ts
import { Router as Router4 } from "express";

// src/data/content.ts
var REFERENCES = {
  icmrNin: {
    title: "Dietary Guidelines for Indians and food composition data",
    organisation: "ICMR \u2013 National Institute of Nutrition",
    url: "https://www.nin.res.in/"
  },
  whoHealthyDiet: {
    title: "Healthy diet fact sheet",
    organisation: "World Health Organization",
    url: "https://www.who.int/news-room/fact-sheets/detail/healthy-diet"
  },
  whoActivity: {
    title: "Physical activity fact sheet",
    organisation: "World Health Organization",
    url: "https://www.who.int/news-room/fact-sheets/detail/physical-activity"
  },
  whoWater: {
    title: "Drinking-water fact sheet",
    organisation: "World Health Organization",
    url: "https://www.who.int/news-room/fact-sheets/detail/drinking-water"
  },
  whoHeat: {
    title: "Climate change, heat and health",
    organisation: "World Health Organization",
    url: "https://www.who.int/news-room/fact-sheets/detail/climate-change-heat-and-health"
  },
  whoDengue: {
    title: "Dengue and severe dengue fact sheet",
    organisation: "World Health Organization",
    url: "https://www.who.int/news-room/fact-sheets/detail/dengue-and-severe-dengue"
  },
  whoFoodSafety: {
    title: "Food safety fact sheet",
    organisation: "World Health Organization",
    url: "https://www.who.int/news-room/fact-sheets/detail/food-safety"
  },
  whoIpc: {
    title: "Infection prevention and control",
    organisation: "World Health Organization",
    url: "https://www.who.int/health-topics/infection-prevention-and-control"
  },
  whoMentalHealth: {
    title: "Mental health",
    organisation: "World Health Organization",
    url: "https://www.who.int/health-topics/mental-health"
  },
  ayush: {
    title: "Ministry of Ayush \u2013 Ayurveda and Indian knowledge systems",
    organisation: "Government of India",
    url: "https://ayush.gov.in/"
  },
  mohfw: {
    title: "Ministry of Health and Family Welfare",
    organisation: "Government of India",
    url: "https://mohfw.gov.in/"
  },
  ncdc: {
    title: "National Centre for Disease Control",
    organisation: "Government of India",
    url: "https://ncdc.mohfw.gov.in/"
  },
  aasm: {
    title: "Sleep duration recommendations and healthy sleep resources",
    organisation: "American Academy of Sleep Medicine",
    url: "https://aasm.org/"
  },
  aaaai: {
    title: "Allergic rhinitis and seasonal allergy resources",
    organisation: "American Academy of Allergy, Asthma & Immunology",
    url: "https://www.aaaai.org/"
  },
  cdcHandwashing: {
    title: "Handwashing and hygiene guidance",
    organisation: "US Centers for Disease Control and Prevention",
    url: "https://www.cdc.gov/handwashing/"
  }
};
var DINACHARYA = [
  {
    id: "wake-schedule",
    title: {
      en: "A consistent wake-up time",
      hi: "\u0928\u093F\u092F\u092E\u093F\u0924 \u091C\u093E\u0917\u0928\u0947 \u0915\u093E \u0938\u092E\u092F",
      kn: "\u0CA8\u0CBF\u0CAF\u0CAE\u0CBF\u0CA4 \u0C8E\u0C9A\u0CCD\u0C9A\u0CB0\u0C97\u0CCA\u0CB3\u0CCD\u0CB3\u0CC1\u0CB5 \u0CB8\u0CAE\u0CAF"
    },
    summary: {
      en: "Waking at a similar time each day supports the body clock. Start with a change you can keep.",
      hi: "\u0939\u0930 \u0926\u093F\u0928 \u0932\u0917\u092D\u0917 \u090F\u0915 \u0939\u0940 \u0938\u092E\u092F \u091C\u093E\u0917\u0928\u0947 \u0938\u0947 \u0936\u0930\u0940\u0930 \u0915\u0940 \u0906\u0902\u0924\u0930\u093F\u0915 \u0918\u0921\u093C\u0940 \u0938\u094D\u0925\u093F\u0930 \u0930\u0939\u0924\u0940 \u0939\u0948\u0964 \u091B\u094B\u091F\u0940, \u091F\u093F\u0915\u093E\u090A \u0936\u0941\u0930\u0941\u0906\u0924 \u0915\u0930\u0947\u0902\u0964",
      kn: "\u0CAA\u0CCD\u0CB0\u0CA4\u0CBF\u0CA6\u0CBF\u0CA8 \u0CB8\u0CB0\u0CBF\u0CB8\u0CC1\u0CAE\u0CBE\u0CB0\u0CC1 \u0C92\u0C82\u0CA6\u0CC7 \u0CB8\u0CAE\u0CAF\u0C95\u0CCD\u0C95\u0CC6 \u0C8E\u0CA6\u0CCD\u0CA6\u0CB0\u0CC6 \u0CA6\u0CC7\u0CB9\u0CA6 \u0C92\u0CB3\u0C97\u0CBF\u0CA8 \u0C97\u0CA1\u0CBF\u0CAF\u0CBE\u0CB0 \u0CB8\u0CCD\u0CA5\u0CBF\u0CB0\u0CB5\u0CBE\u0C97\u0CBF\u0CB0\u0CC1\u0CA4\u0CCD\u0CA4\u0CA6\u0CC6. \u0CA8\u0CBF\u0CAE\u0C97\u0CC6 \u0CB8\u0CBE\u0CA7\u0CCD\u0CAF\u0CB5\u0CBE\u0CA6 \u0CB8\u0CA3\u0CCD\u0CA3 \u0CAC\u0CA6\u0CB2\u0CBE\u0CB5\u0CA3\u0CC6\u0CAF\u0CBF\u0C82\u0CA6 \u0C86\u0CB0\u0C82\u0CAD\u0CBF\u0CB8\u0CBF."
    },
    timeOfDay: "morning",
    icon: "sunrise",
    traditional: "Classical Ayurvedic texts describe a daily routine (dinacharya) that begins before sunrise. The period before dawn is traditionally called Brahma muhurta and is associated with calmness and study. The texts present this as a disciplined ideal, not a universal medical prescription.",
    steps: [
      "Choose a wake-up time you can realistically keep on most days.",
      "Keep the same time on weekends where possible, allowing small flexibility.",
      "Place your alarm away from the bed and expose yourself to daylight soon after waking.",
      "Avoid checking the phone for the first 10\u201315 minutes if that helps you start calmly."
    ],
    benefits: [
      "A regular sleep\u2013wake schedule is associated with better sleep quality.",
      "Morning light exposure helps anchor the circadian rhythm.",
      "A predictable start can make time for breakfast, movement and hydration."
    ],
    science: "Sleep research consistently supports regularity of sleep and wake times. Morning light exposure is a well-established circadian cue. There is no requirement to wake before sunrise; the useful modern principle is consistency and adequate sleep duration.",
    precautions: [
      "If you have a sleep disorder, work shifts, or care for a newborn, adapt the routine rather than forcing an early rise.",
      "Persistent insomnia or daytime sleepiness deserves professional assessment."
    ],
    references: [REFERENCES.aasm, REFERENCES.ayush]
  },
  {
    id: "oral-care",
    title: {
      en: "Oral and personal hygiene",
      hi: "\u092E\u0941\u0901\u0939 \u0914\u0930 \u0935\u094D\u092F\u0915\u094D\u0924\u093F\u0917\u0924 \u0938\u094D\u0935\u091A\u094D\u091B\u0924\u093E",
      kn: "\u0CAC\u0CBE\u0CAF\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB5\u0CC8\u0CAF\u0C95\u0CCD\u0CA4\u0CBF\u0C95 \u0CB8\u0CCD\u0CB5\u0C9A\u0CCD\u0C9B\u0CA4\u0CC6"
    },
    summary: {
      en: "Brush twice a day and keep hands clean. These simple habits prevent common infections.",
      hi: "\u0926\u093F\u0928 \u092E\u0947\u0902 \u0926\u094B \u092C\u093E\u0930 \u092C\u094D\u0930\u0936 \u0915\u0930\u0947\u0902 \u0914\u0930 \u0939\u093E\u0925 \u0938\u093E\u092B \u0930\u0916\u0947\u0902\u0964 \u092F\u0947 \u0938\u0930\u0932 \u0906\u0926\u0924\u0947\u0902 \u0938\u093E\u092E\u093E\u0928\u094D\u092F \u0938\u0902\u0915\u094D\u0930\u092E\u0923\u094B\u0902 \u0938\u0947 \u092C\u091A\u093E\u0935 \u092E\u0947\u0902 \u092E\u0926\u0926 \u0915\u0930\u0924\u0940 \u0939\u0948\u0902\u0964",
      kn: "\u0CA6\u0CBF\u0CA8\u0C95\u0CCD\u0C95\u0CC6 \u0C8E\u0CB0\u0CA1\u0CC1 \u0CAC\u0CBE\u0CB0\u0CBF \u0CB9\u0CB2\u0CCD\u0CB2\u0CC1\u0CA5\u0CB3\u0CBF\u0CB8\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C95\u0CC8\u0C97\u0CB3\u0CA8\u0CCD\u0CA8\u0CC1 \u0CB8\u0CCD\u0CB5\u0C9A\u0CCD\u0C9B\u0CB5\u0CBE\u0C97\u0CBF\u0CA1\u0CBF. \u0C88 \u0CB8\u0CB0\u0CB3 \u0C85\u0CAD\u0CCD\u0CAF\u0CBE\u0CB8\u0C97\u0CB3\u0CC1 \u0CB8\u0CBE\u0CAE\u0CBE\u0CA8\u0CCD\u0CAF \u0CB8\u0CCB\u0C82\u0C95\u0CC1\u0C97\u0CB3\u0CA8\u0CCD\u0CA8\u0CC1 \u0CA4\u0CA1\u0CC6\u0C97\u0C9F\u0CCD\u0C9F\u0CB2\u0CC1 \u0CB8\u0CB9\u0CBE\u0CAF \u0CAE\u0CBE\u0CA1\u0CC1\u0CA4\u0CCD\u0CA4\u0CB5\u0CC6."
    },
    timeOfDay: "morning",
    icon: "smile",
    traditional: "Dinacharya includes cleansing the mouth, face and senses on waking. Traditional practices such as tongue scraping and oil pulling are described in Ayurvedic texts; evidence for some of these practices is limited.",
    steps: [
      "Brush your teeth for about two minutes with fluoride toothpaste, morning and before bed.",
      "Clean between the teeth daily with floss or an interdental brush.",
      "Wash hands with soap and water after using the toilet, before cooking and before eating.",
      "Keep nails short and clean; bathe regularly according to your climate and activity."
    ],
    benefits: [
      "Fluoride toothpaste helps prevent dental caries.",
      "Hand hygiene reduces the spread of respiratory and gastrointestinal infections.",
      "Regular hygiene supports comfort and social well-being."
    ],
    science: "Dental and hand-hygiene guidance is well established in public health. Tongue cleaning may help reduce mouth odour, but oil pulling should not replace brushing or dental care.",
    precautions: [
      "Do not swallow oil used for oil pulling; it is not a treatment for dental disease.",
      "See a dentist for bleeding gums, persistent pain or sores that do not heal."
    ],
    references: [REFERENCES.cdcHandwashing, REFERENCES.whoIpc, REFERENCES.ayush]
  },
  {
    id: "morning-hydration",
    title: {
      en: "Rehydrate after waking",
      hi: "\u0938\u0941\u092C\u0939 \u091C\u0932 \u0938\u0947\u0935\u0928",
      kn: "\u0CAC\u0CC6\u0CB3\u0C97\u0CCD\u0C97\u0CC6 \u0CA8\u0CC0\u0CB0\u0CC1 \u0C95\u0CC1\u0CA1\u0CBF\u0CAF\u0CC1\u0CB5\u0CC1\u0CA6\u0CC1"
    },
    summary: {
      en: "Drink water according to thirst and your climate. There is no single perfect morning amount.",
      hi: "\u092A\u094D\u092F\u093E\u0938 \u0914\u0930 \u092E\u094C\u0938\u092E \u0915\u0947 \u0905\u0928\u0941\u0938\u093E\u0930 \u092A\u093E\u0928\u0940 \u092A\u093F\u090F\u0901\u0964 \u0938\u0941\u092C\u0939 \u092A\u093E\u0928\u0940 \u0915\u0940 \u0915\u094B\u0908 \u090F\u0915 \u0928\u093F\u0936\u094D\u091A\u093F\u0924 \u092E\u093E\u0924\u094D\u0930\u093E \u0938\u092C\u0915\u0947 \u0932\u093F\u090F \u0938\u0939\u0940 \u0928\u0939\u0940\u0902 \u0939\u0948\u0964",
      kn: "\u0CAC\u0CBE\u0CAF\u0CBE\u0CB0\u0CBF\u0C95\u0CC6 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB9\u0CB5\u0CBE\u0CAE\u0CBE\u0CA8\u0C95\u0CCD\u0C95\u0CC6 \u0C85\u0CA8\u0CC1\u0C97\u0CC1\u0CA3\u0CB5\u0CBE\u0C97\u0CBF \u0CA8\u0CC0\u0CB0\u0CC1 \u0C95\u0CC1\u0CA1\u0CBF\u0CAF\u0CBF\u0CB0\u0CBF. \u0CAC\u0CC6\u0CB3\u0C97\u0CCD\u0C97\u0CC6 \u0CA8\u0CBF\u0CB0\u0CCD\u0CA6\u0CBF\u0CB7\u0CCD\u0C9F \u0CAA\u0CCD\u0CB0\u0CAE\u0CBE\u0CA3\u0CA6 \u0CA8\u0CC0\u0CB0\u0CC1 \u0C8E\u0CB2\u0CCD\u0CB2\u0CB0\u0CBF\u0C97\u0CC2 \u0CB8\u0CB0\u0CBF\u0CAF\u0CB2\u0CCD\u0CB2."
    },
    timeOfDay: "morning",
    icon: "droplets",
    traditional: "Ayurvedic dinacharya commonly recommends drinking water in the morning, sometimes warm water, to support digestion. The exact quantity and temperature are traditionally individualised.",
    steps: [
      "Keep a covered water bottle beside your bed or in the kitchen.",
      "Drink a glass of water if you feel thirsty after waking.",
      "Spread intake through the day rather than forcing large amounts at once.",
      "Increase fluids in hot weather and during physical activity."
    ],
    benefits: [
      "Fluids support temperature regulation, digestion and kidney function.",
      "A morning drink can be a convenient prompt to start hydration early.",
      "Older adults may notice thirst less reliably and benefit from regular sips."
    ],
    science: "Water requirements vary with body size, climate, diet and activity. Health authorities generally recommend drinking according to thirst and avoiding both dehydration and excessive intake. There is no strong evidence that a specific volume of warm water has unique health benefits.",
    precautions: [
      "People with heart, kidney or liver conditions may need fluid limits prescribed by a clinician.",
      "Do not drink extremely hot water; it can irritate the mouth and oesophagus.",
      "Very large rapid water intake can be dangerous (hyponatraemia)."
    ],
    references: [REFERENCES.whoWater, REFERENCES.icmrNin]
  },
  {
    id: "movement",
    title: {
      en: "Morning movement and yoga",
      hi: "\u0938\u0941\u092C\u0939 \u0915\u0940 \u0917\u0924\u093F \u0914\u0930 \u092F\u094B\u0917",
      kn: "\u0CAC\u0CC6\u0CB3\u0C97\u0CBF\u0CA8 \u0C9A\u0CB2\u0CA8\u0CC6 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAF\u0CCB\u0C97"
    },
    summary: {
      en: "Move your body most days. Even a short walk or gentle stretch counts.",
      hi: "\u0905\u0927\u093F\u0915\u093E\u0902\u0936 \u0926\u093F\u0928\u094B\u0902 \u092E\u0947\u0902 \u0936\u0930\u0940\u0930 \u0915\u094B \u0917\u0924\u093F \u0926\u0947\u0902\u0964 \u0925\u094B\u0921\u093C\u0940 \u0926\u0947\u0930 \u091F\u0939\u0932\u0928\u093E \u092F\u093E \u0939\u0932\u094D\u0915\u0940 \u0938\u094D\u091F\u094D\u0930\u0947\u091A\u093F\u0902\u0917 \u092D\u0940 \u0932\u093E\u092D\u0926\u093E\u092F\u0915 \u0939\u0948\u0964",
      kn: "\u0CAC\u0CB9\u0CC1\u0CA4\u0CC7\u0C95 \u0CA6\u0CBF\u0CA8\u0C97\u0CB3\u0CB2\u0CCD\u0CB2\u0CBF \u0CA6\u0CC7\u0CB9\u0C95\u0CCD\u0C95\u0CC6 \u0C9A\u0CB2\u0CA8\u0CC6 \u0CA8\u0CC0\u0CA1\u0CBF. \u0CB8\u0CCD\u0CB5\u0CB2\u0CCD\u0CAA \u0CA8\u0CA1\u0CBF\u0C97\u0CC6 \u0C85\u0CA5\u0CB5\u0CBE \u0CAE\u0CC6\u0CA6\u0CC1\u0CB5\u0CBE\u0CA6 \u0CB8\u0CCD\u0C9F\u0CCD\u0CB0\u0CC6\u0C9A\u0CBF\u0C82\u0C97\u0CCD \u0C95\u0CC2\u0CA1 \u0C89\u0CAA\u0CAF\u0CC1\u0C95\u0CCD\u0CA4."
    },
    timeOfDay: "morning",
    icon: "activity",
    traditional: "Dinacharya includes vyayama (physical exercise) and yoga asanas. Traditional texts emphasise moderation and adjusting practice to season, age and strength.",
    steps: [
      "Aim for at least 150 minutes of moderate activity per week, spread across days.",
      "Try a 10\u201320 minute routine: walking, mobility, or gentle yoga.",
      "Warm up before more vigorous exercise and cool down afterwards.",
      "Break up long sitting periods with a short walk or stretch."
    ],
    benefits: [
      "Regular activity supports heart, metabolic, bone and mental health.",
      "Yoga can improve flexibility, balance and perceived stress.",
      "Morning movement can make activity more likely to happen consistently."
    ],
    science: "WHO physical-activity guidance supports regular aerobic activity and muscle strengthening. Yoga has evidence for modest improvements in flexibility and stress measures, but should be adapted to individual ability.",
    precautions: [
      "Avoid deep inversions or intense breathing practices during pregnancy unless supervised.",
      "Stop if you feel chest pain, dizziness or unusual breathlessness and seek medical help.",
      "People with joint, heart or balance conditions should choose a suitable programme with advice."
    ],
    references: [REFERENCES.whoActivity, REFERENCES.ayush]
  },
  {
    id: "breathing",
    title: {
      en: "A few minutes of calm breathing",
      hi: "\u0915\u0941\u091B \u092E\u093F\u0928\u091F \u0936\u093E\u0902\u0924 \u0936\u094D\u0935\u093E\u0938",
      kn: "\u0C95\u0CC6\u0CB2\u0CB5\u0CC1 \u0CA8\u0CBF\u0CAE\u0CBF\u0CB7\u0C97\u0CB3 \u0CB6\u0CBE\u0C82\u0CA4 \u0C89\u0CB8\u0CBF\u0CB0\u0CBE\u0C9F"
    },
    summary: {
      en: "Slow, comfortable breathing can be a simple pause in a busy day.",
      hi: "\u0927\u0940\u092E\u093E \u0914\u0930 \u0906\u0930\u093E\u092E\u0926\u093E\u092F\u0915 \u0936\u094D\u0935\u093E\u0938 \u0935\u094D\u092F\u0938\u094D\u0924 \u0926\u093F\u0928 \u092E\u0947\u0902 \u090F\u0915 \u0938\u0930\u0932 \u0935\u093F\u0930\u093E\u092E \u0939\u094B \u0938\u0915\u0924\u093E \u0939\u0948\u0964",
      kn: "\u0CA8\u0CBF\u0CA7\u0CBE\u0CA8\u0CB5\u0CBE\u0CA6, \u0C86\u0CB0\u0CBE\u0CAE\u0CA6\u0CBE\u0CAF\u0C95 \u0C89\u0CB8\u0CBF\u0CB0\u0CBE\u0C9F\u0CB5\u0CC1 \u0C95\u0CBE\u0CB0\u0CCD\u0CAF\u0CA8\u0CBF\u0CB0\u0CA4 \u0CA6\u0CBF\u0CA8\u0CA6\u0CB2\u0CCD\u0CB2\u0CBF \u0CB8\u0CB0\u0CB3 \u0CB5\u0CBF\u0CB0\u0CBE\u0CAE\u0CB5\u0CBE\u0C97\u0CAC\u0CB9\u0CC1\u0CA6\u0CC1."
    },
    timeOfDay: "any",
    icon: "wind",
    traditional: "Pranayama is a set of traditional breathing practices described in yoga texts. Different practices have different intended effects and are traditionally taught with supervision.",
    steps: [
      "Sit comfortably with the spine upright and shoulders relaxed.",
      "Breathe in gently through the nose and out slowly, without forcing.",
      "Continue for 2\u20135 minutes, keeping the breath smooth and unstrained.",
      "Return to normal breathing if you feel light-headed."
    ],
    benefits: [
      "Slow breathing may increase a sense of calm.",
      "A short breathing pause can be a practical screen break.",
      "It requires no equipment and is easy to repeat."
    ],
    science: "Slow-paced breathing has been studied for stress and autonomic regulation with generally small-to-moderate effects. Evidence is not strong enough to claim it treats medical conditions.",
    precautions: [
      "Avoid forceful breath retention, especially with heart or lung disease, pregnancy, or uncontrolled blood pressure.",
      "Do not practise breath holds in water.",
      "Stop if you feel faint, tingly or distressed."
    ],
    references: [REFERENCES.whoMentalHealth, REFERENCES.ayush]
  },
  {
    id: "meal-rhythm",
    title: {
      en: "Regular, balanced meals",
      hi: "\u0928\u093F\u092F\u092E\u093F\u0924 \u0914\u0930 \u0938\u0902\u0924\u0941\u0932\u093F\u0924 \u092D\u094B\u091C\u0928",
      kn: "\u0CA8\u0CBF\u0CAF\u0CAE\u0CBF\u0CA4 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB8\u0CAE\u0CA4\u0CCB\u0CB2\u0CBF\u0CA4 \u0C8A\u0C9F"
    },
    summary: {
      en: "Keep meal times reasonably regular and include variety rather than rigid rules.",
      hi: "\u092D\u094B\u091C\u0928 \u0915\u0947 \u0938\u092E\u092F \u0915\u094B \u0932\u0917\u092D\u0917 \u0928\u093F\u092F\u092E\u093F\u0924 \u0930\u0916\u0947\u0902 \u0914\u0930 \u0915\u0920\u094B\u0930 \u0928\u093F\u092F\u092E\u094B\u0902 \u0915\u0940 \u091C\u0917\u0939 \u0935\u093F\u0935\u093F\u0927\u0924\u093E \u091A\u0941\u0928\u0947\u0902\u0964",
      kn: "\u0C8A\u0C9F\u0CA6 \u0CB8\u0CAE\u0CAF\u0CB5\u0CA8\u0CCD\u0CA8\u0CC1 \u0CB8\u0CB0\u0CBF\u0CB8\u0CC1\u0CAE\u0CBE\u0CB0\u0CC1 \u0CA8\u0CBF\u0CAF\u0CAE\u0CBF\u0CA4\u0CB5\u0CBE\u0C97\u0CBF\u0CA1\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C95\u0C9F\u0CCD\u0C9F\u0CC1\u0CA8\u0CBF\u0C9F\u0CCD\u0C9F\u0CBF\u0CA8 \u0CA8\u0CBF\u0CAF\u0CAE\u0C97\u0CB3 \u0CAC\u0CA6\u0CB2\u0CC1 \u0CB5\u0CC8\u0CB5\u0CBF\u0CA7\u0CCD\u0CAF\u0CA4\u0CC6\u0CAF\u0CA8\u0CCD\u0CA8\u0CC1 \u0C86\u0CB0\u0CBF\u0CB8\u0CBF."
    },
    timeOfDay: "day",
    icon: "utensils",
    traditional: "Ayurvedic guidance emphasises eating at regular times, according to digestive capacity, and avoiding repeated overeating. Modern nutrition also values structure and variety.",
    steps: [
      "Plan meals at times that fit your work and sleep schedule.",
      "Build meals around vegetables, a protein source and a whole-grain staple.",
      "Eat slowly and stop when comfortably full rather than overly full.",
      "Keep water available and drink with meals according to comfort."
    ],
    benefits: [
      "Regular meals can support energy levels and reduce impulsive snacking.",
      "Variety helps meet protein, fibre, vitamin and mineral needs.",
      "A predictable rhythm can make healthy choices easier."
    ],
    science: "Balanced diets emphasise vegetables, fruits, whole grains, pulses, nuts and adequate protein while limiting excess salt, added sugar and highly processed foods. Meal timing evidence is evolving; regularity and total diet quality matter more than a perfect clock.",
    precautions: [
      "People with diabetes, kidney disease or other conditions may need individual meal plans from a qualified professional.",
      "Do not follow very low-calorie or restrictive plans without medical supervision."
    ],
    references: [REFERENCES.icmrNin, REFERENCES.whoHealthyDiet]
  },
  {
    id: "screen-breaks",
    title: {
      en: "Screen breaks and eye comfort",
      hi: "\u0938\u094D\u0915\u094D\u0930\u0940\u0928 \u0935\u093F\u0930\u093E\u092E \u0914\u0930 \u0906\u0901\u0916\u094B\u0902 \u0915\u0940 \u0926\u0947\u0916\u092D\u093E\u0932",
      kn: "\u0CB8\u0CCD\u0C95\u0CCD\u0CB0\u0CC0\u0CA8\u0CCD \u0CB5\u0CBF\u0CB0\u0CBE\u0CAE \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C95\u0CA3\u0CCD\u0CA3\u0CBF\u0CA8 \u0C86\u0CB0\u0CC8\u0C95\u0CC6"
    },
    summary: {
      en: "Look away from the screen regularly and move every hour.",
      hi: "\u0928\u093F\u092F\u092E\u093F\u0924 \u0930\u0942\u092A \u0938\u0947 \u0938\u094D\u0915\u094D\u0930\u0940\u0928 \u0938\u0947 \u0926\u0942\u0930 \u0926\u0947\u0916\u0947\u0902 \u0914\u0930 \u0939\u0930 \u0918\u0902\u091F\u0947 \u0925\u094B\u0921\u093C\u093E \u091A\u0932\u0947\u0902\u0964",
      kn: "\u0CA8\u0CBF\u0CAF\u0CAE\u0CBF\u0CA4\u0CB5\u0CBE\u0C97\u0CBF \u0CB8\u0CCD\u0C95\u0CCD\u0CB0\u0CC0\u0CA8\u0CCD\u200C\u0CA8\u0CBF\u0C82\u0CA6 \u0CA6\u0CC2\u0CB0 \u0CA8\u0CCB\u0CA1\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAA\u0CCD\u0CB0\u0CA4\u0CBF \u0C97\u0C82\u0C9F\u0CC6\u0C97\u0CC6 \u0CB8\u0CCD\u0CB5\u0CB2\u0CCD\u0CAA \u0C9A\u0CB2\u0CBF\u0CB8\u0CBF."
    },
    timeOfDay: "day",
    icon: "monitor",
    traditional: "Traditional daily routines include periods of sensory rest. Modern screen habits are new, so traditional texts do not directly address them; the principle of balancing activity and rest is relevant.",
    steps: [
      "Follow the 20-20-20 habit: every 20 minutes, look about 6 metres away for 20 seconds.",
      "Stand, stretch or walk for a few minutes every hour.",
      "Adjust screen brightness, text size and chair height for comfort.",
      "Avoid screens for a while before sleep when possible."
    ],
    benefits: [
      "Breaks can reduce eye strain and stiffness from long sitting.",
      "Regular movement supports circulation and focus.",
      "Less evening screen use can support wind-down."
    ],
    science: "Frequent visual breaks are commonly recommended for digital eye strain, though evidence on specific protocols is limited. Reducing prolonged sitting is supported by physical-activity guidance.",
    precautions: [
      "Persistent eye pain, sudden vision changes or severe headaches need professional assessment.",
      "Do not use eye drops or supplements without advice if you have an eye condition."
    ],
    references: [REFERENCES.whoActivity, REFERENCES.aasm]
  },
  {
    id: "wind-down",
    title: {
      en: "Evening wind-down and sleep",
      hi: "\u0936\u093E\u092E \u0915\u094B \u0935\u093F\u0936\u094D\u0930\u093E\u092E \u0914\u0930 \u0928\u0940\u0902\u0926",
      kn: "\u0CB8\u0C82\u0C9C\u0CC6 \u0CB5\u0CBF\u0CB6\u0CCD\u0CB0\u0CBE\u0C82\u0CA4\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CA8\u0CBF\u0CA6\u0CCD\u0CB0\u0CC6"
    },
    summary: {
      en: "Give yourself a predictable, calm transition from day to sleep.",
      hi: "\u0926\u093F\u0928 \u0938\u0947 \u0928\u0940\u0902\u0926 \u0915\u0940 \u0913\u0930 \u091C\u093E\u0928\u0947 \u0915\u0947 \u0932\u093F\u090F \u090F\u0915 \u0928\u093F\u092F\u092E\u093F\u0924 \u0914\u0930 \u0936\u093E\u0902\u0924 \u0938\u092E\u092F \u092C\u0928\u093E\u090F\u0901\u0964",
      kn: "\u0CA6\u0CBF\u0CA8\u0CA6\u0CBF\u0C82\u0CA6 \u0CA8\u0CBF\u0CA6\u0CCD\u0CB0\u0CC6\u0C97\u0CC6 \u0CB9\u0CCB\u0C97\u0CB2\u0CC1 \u0CA8\u0CBF\u0CAF\u0CAE\u0CBF\u0CA4 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB6\u0CBE\u0C82\u0CA4 \u0CB8\u0CAE\u0CAF\u0CB5\u0CA8\u0CCD\u0CA8\u0CC1 \u0CAE\u0CBE\u0CA1\u0CBF\u0C95\u0CCA\u0CB3\u0CCD\u0CB3\u0CBF."
    },
    timeOfDay: "evening",
    icon: "moon",
    traditional: "Dinacharya also includes a night routine (ratricharya): a light evening meal, calming activities and sleep at an appropriate hour. Traditional texts recommend sleep in a clean, quiet space.",
    steps: [
      "Set a bedtime that allows 7\u20139 hours of sleep for most adults.",
      "Dim lights and reduce stimulating content in the last hour.",
      "Keep the bedroom cool, dark and quiet where possible.",
      "Avoid caffeine late in the day if it affects your sleep."
    ],
    benefits: [
      "A wind-down routine can make falling asleep easier.",
      "Adequate sleep supports mood, memory and metabolic health.",
      "Regular sleep timing supports the circadian rhythm."
    ],
    science: "Sleep hygiene recommendations include a regular schedule, a comfortable environment and limiting caffeine and evening stimulation. Individual sleep needs vary; persistent problems should be assessed professionally.",
    precautions: [
      "Do not use alcohol as a sleep aid; it disrupts sleep quality.",
      "Loud snoring with pauses, or severe daytime sleepiness, should be medically evaluated.",
      "Sleeping pills should only be used under medical guidance."
    ],
    references: [REFERENCES.aasm, REFERENCES.whoMentalHealth]
  },
  {
    id: "abhyanga",
    title: {
      en: "Abhyanga (traditional oil massage)",
      hi: "\u0905\u092D\u094D\u092F\u0902\u0917 (\u092A\u093E\u0930\u0902\u092A\u0930\u093F\u0915 \u0924\u0947\u0932 \u092E\u093E\u0932\u093F\u0936)",
      kn: "\u0C85\u0CAD\u0CCD\u0CAF\u0C82\u0C97 (\u0CB8\u0CBE\u0C82\u0CAA\u0CCD\u0CB0\u0CA6\u0CBE\u0CAF\u0CBF\u0C95 \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6 \u0CAE\u0CB8\u0CBE\u0C9C\u0CCD)"
    },
    summary: {
      en: "A traditional self-massage practice. Treat it as optional and use suitable oil with care.",
      hi: "\u092F\u0939 \u090F\u0915 \u092A\u093E\u0930\u0902\u092A\u0930\u093F\u0915 \u0938\u094D\u0935-\u092E\u093E\u0932\u093F\u0936 \u0905\u092D\u094D\u092F\u093E\u0938 \u0939\u0948\u0964 \u0907\u0938\u0947 \u0935\u0948\u0915\u0932\u094D\u092A\u093F\u0915 \u092E\u093E\u0928\u0947\u0902 \u0914\u0930 \u0909\u092A\u092F\u0941\u0915\u094D\u0924 \u0924\u0947\u0932 \u0915\u093E \u0938\u093E\u0935\u0927\u093E\u0928\u0940 \u0938\u0947 \u0909\u092A\u092F\u094B\u0917 \u0915\u0930\u0947\u0902\u0964",
      kn: "\u0C87\u0CA6\u0CC1 \u0CB8\u0CBE\u0C82\u0CAA\u0CCD\u0CB0\u0CA6\u0CBE\u0CAF\u0CBF\u0C95 \u0CB8\u0CCD\u0CB5\u0CAF\u0C82 \u0CAE\u0CB8\u0CBE\u0C9C\u0CCD \u0C85\u0CAD\u0CCD\u0CAF\u0CBE\u0CB8. \u0C87\u0CA6\u0CA8\u0CCD\u0CA8\u0CC1 \u0C90\u0C9A\u0CCD\u0C9B\u0CBF\u0C95\u0CB5\u0CC6\u0C82\u0CA6\u0CC1 \u0CAA\u0CB0\u0CBF\u0C97\u0CA3\u0CBF\u0CB8\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB8\u0CC2\u0C95\u0CCD\u0CA4\u0CB5\u0CBE\u0CA6 \u0C8E\u0CA3\u0CCD\u0CA3\u0CC6\u0CAF\u0CA8\u0CCD\u0CA8\u0CC1 \u0C8E\u0C9A\u0CCD\u0C9A\u0CB0\u0CBF\u0C95\u0CC6\u0CAF\u0CBF\u0C82\u0CA6 \u0CAC\u0CB3\u0CB8\u0CBF."
    },
    timeOfDay: "morning",
    icon: "sparkles",
    traditional: "Abhyanga is described in Ayurvedic texts as applying warm oil to the body, often before bathing. It is traditionally said to support comfort, skin care and relaxation. These claims are largely traditional.",
    steps: [
      "Choose a plain, skin-suitable oil; patch-test on a small area first.",
      "Warm a small amount in your palms and massage gently for a few minutes if you wish.",
      "Bathe afterwards and clean the floor to prevent slipping.",
      "Skip if you have inflamed skin, a rash or an open wound."
    ],
    benefits: [
      "Gentle massage can feel relaxing.",
      "It can be a deliberate self-care pause.",
      "A small amount of oil may help dry skin feel comfortable."
    ],
    science: "Massage has modest evidence for short-term relaxation and musculoskeletal comfort. There is no strong evidence that oil massage detoxifies the body or prevents disease. Benefits for skin depend on the product and individual response.",
    precautions: [
      "Avoid on broken, infected or highly reactive skin.",
      "Use caution in bathrooms; oil increases slip risk.",
      "Do not use essential oils undiluted or ingest massage oil.",
      "People with bleeding disorders or on blood thinners should avoid vigorous massage."
    ],
    references: [REFERENCES.ayush]
  }
];
var PRACTICE_CATEGORIES = [
  {
    id: "nutrition",
    title: { en: "Nutrition", hi: "\u092A\u094B\u0937\u0923", kn: "\u0CAA\u0CCB\u0CB7\u0CA3\u0CC6" },
    description: {
      en: "Small food choices that support health and reduce waste.",
      hi: "\u0938\u094D\u0935\u093E\u0938\u094D\u0925\u094D\u092F \u0915\u094B \u0938\u0939\u093E\u0930\u093E \u0926\u0947\u0928\u0947 \u0914\u0930 \u0905\u092A\u0936\u093F\u0937\u094D\u091F \u0918\u091F\u093E\u0928\u0947 \u0935\u093E\u0932\u0947 \u091B\u094B\u091F\u0947 \u092D\u094B\u091C\u0928-\u091A\u092F\u0928\u0964",
      kn: "\u0C86\u0CB0\u0CCB\u0C97\u0CCD\u0CAF\u0C95\u0CCD\u0C95\u0CC6 \u0CB8\u0CB9\u0C95\u0CBE\u0CB0\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB5\u0CCD\u0CAF\u0CB0\u0CCD\u0CA5\u0CB5\u0CA8\u0CCD\u0CA8\u0CC1 \u0C95\u0CA1\u0CBF\u0CAE\u0CC6 \u0CAE\u0CBE\u0CA1\u0CC1\u0CB5 \u0CB8\u0CA3\u0CCD\u0CA3 \u0C86\u0CB9\u0CBE\u0CB0 \u0C86\u0CAF\u0CCD\u0C95\u0CC6\u0C97\u0CB3\u0CC1."
    },
    icon: "salad"
  },
  {
    id: "activity",
    title: { en: "Physical activity", hi: "\u0936\u093E\u0930\u0940\u0930\u093F\u0915 \u0917\u0924\u093F\u0935\u093F\u0927\u093F", kn: "\u0CA6\u0CC8\u0CB9\u0CBF\u0C95 \u0C9A\u0C9F\u0CC1\u0CB5\u0C9F\u0CBF\u0C95\u0CC6" },
    description: {
      en: "Move regularly in ways that fit your body and day.",
      hi: "\u0905\u092A\u0928\u0947 \u0936\u0930\u0940\u0930 \u0914\u0930 \u0926\u093F\u0928\u091A\u0930\u094D\u092F\u093E \u0915\u0947 \u0905\u0928\u0941\u0938\u093E\u0930 \u0928\u093F\u092F\u092E\u093F\u0924 \u0917\u0924\u093F \u0915\u0930\u0947\u0902\u0964",
      kn: "\u0CA8\u0CBF\u0CAE\u0CCD\u0CAE \u0CA6\u0CC7\u0CB9 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CA6\u0CBF\u0CA8\u0C95\u0CCD\u0C95\u0CC6 \u0CB9\u0CCA\u0C82\u0CA6\u0CC1\u0CB5 \u0CB0\u0CC0\u0CA4\u0CBF\u0CAF\u0CB2\u0CCD\u0CB2\u0CBF \u0CA8\u0CBF\u0CAF\u0CAE\u0CBF\u0CA4\u0CB5\u0CBE\u0C97\u0CBF \u0C9A\u0CB2\u0CBF\u0CB8\u0CBF."
    },
    icon: "footprints"
  },
  {
    id: "hydration",
    title: { en: "Hydration", hi: "\u091C\u0932 \u0938\u0902\u0924\u0941\u0932\u0928", kn: "\u0C9C\u0CB2 \u0CB8\u0CAE\u0CA4\u0CCB\u0CB2\u0CA8" },
    description: {
      en: "Drink according to thirst, climate and activity.",
      hi: "\u092A\u094D\u092F\u093E\u0938, \u092E\u094C\u0938\u092E \u0914\u0930 \u0917\u0924\u093F\u0935\u093F\u0927\u093F \u0915\u0947 \u0905\u0928\u0941\u0938\u093E\u0930 \u092A\u093E\u0928\u0940 \u092A\u093F\u090F\u0901\u0964",
      kn: "\u0CAC\u0CBE\u0CAF\u0CBE\u0CB0\u0CBF\u0C95\u0CC6, \u0CB9\u0CB5\u0CBE\u0CAE\u0CBE\u0CA8 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C9A\u0C9F\u0CC1\u0CB5\u0C9F\u0CBF\u0C95\u0CC6\u0C97\u0CC6 \u0C85\u0CA8\u0CC1\u0C97\u0CC1\u0CA3\u0CB5\u0CBE\u0C97\u0CBF \u0CA8\u0CC0\u0CB0\u0CC1 \u0C95\u0CC1\u0CA1\u0CBF\u0CAF\u0CBF\u0CB0\u0CBF."
    },
    icon: "droplets"
  },
  {
    id: "sleep",
    title: { en: "Sleep", hi: "\u0928\u0940\u0902\u0926", kn: "\u0CA8\u0CBF\u0CA6\u0CCD\u0CB0\u0CC6" },
    description: {
      en: "Protect a regular and restful sleep window.",
      hi: "\u0928\u093F\u092F\u092E\u093F\u0924 \u0914\u0930 \u0906\u0930\u093E\u092E\u0926\u093E\u092F\u0915 \u0928\u0940\u0902\u0926 \u0915\u0947 \u0938\u092E\u092F \u0915\u0940 \u0930\u0915\u094D\u0937\u093E \u0915\u0930\u0947\u0902\u0964",
      kn: "\u0CA8\u0CBF\u0CAF\u0CAE\u0CBF\u0CA4 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C86\u0CB0\u0CBE\u0CAE\u0CA6\u0CBE\u0CAF\u0C95 \u0CA8\u0CBF\u0CA6\u0CCD\u0CB0\u0CC6\u0CAF \u0CB8\u0CAE\u0CAF\u0CB5\u0CA8\u0CCD\u0CA8\u0CC1 \u0C95\u0CBE\u0CAA\u0CBE\u0CA1\u0CBF."
    },
    icon: "moon"
  },
  {
    id: "mental",
    title: { en: "Mental well-being", hi: "\u092E\u093E\u0928\u0938\u093F\u0915 \u0938\u094D\u0935\u093E\u0938\u094D\u0925\u094D\u092F", kn: "\u0CAE\u0CBE\u0CA8\u0CB8\u0CBF\u0C95 \u0C86\u0CB0\u0CCB\u0C97\u0CCD\u0CAF" },
    description: {
      en: "Small pauses, connection and kindness towards yourself.",
      hi: "\u091B\u094B\u091F\u0947 \u0935\u093F\u0930\u093E\u092E, \u091C\u0941\u0921\u093C\u093E\u0935 \u0914\u0930 \u0938\u094D\u0935\u092F\u0902 \u0915\u0947 \u092A\u094D\u0930\u0924\u093F \u0926\u092F\u093E\u0964",
      kn: "\u0CB8\u0CA3\u0CCD\u0CA3 \u0CB5\u0CBF\u0CB0\u0CBE\u0CAE\u0C97\u0CB3\u0CC1, \u0CB8\u0C82\u0CAA\u0CB0\u0CCD\u0C95 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB8\u0CCD\u0CB5\u0CAF\u0C82 \u0C95\u0CB0\u0CC1\u0CA3\u0CC6."
    },
    icon: "heart"
  },
  {
    id: "environment",
    title: { en: "Environmental sustainability", hi: "\u092A\u0930\u094D\u092F\u093E\u0935\u0930\u0923\u0940\u092F \u0938\u094D\u0925\u093F\u0930\u0924\u093E", kn: "\u0CAA\u0CB0\u0CBF\u0CB8\u0CB0 \u0CB8\u0CCD\u0CA5\u0CBF\u0CB0\u0CA4\u0CC6" },
    description: {
      en: "Habits that are good for you and lighter on the planet.",
      hi: "\u0906\u092A\u0915\u0947 \u0914\u0930 \u092A\u0930\u094D\u092F\u093E\u0935\u0930\u0923 \u0926\u094B\u0928\u094B\u0902 \u0915\u0947 \u0932\u093F\u090F \u092C\u0947\u0939\u0924\u0930 \u0906\u0926\u0924\u0947\u0902\u0964",
      kn: "\u0CA8\u0CBF\u0CAE\u0C97\u0CC2 \u0CAA\u0CB0\u0CBF\u0CB8\u0CB0\u0C95\u0CCD\u0C95\u0CC2 \u0C92\u0CB3\u0CCD\u0CB3\u0CC6\u0CAF \u0C85\u0CAD\u0CCD\u0CAF\u0CBE\u0CB8\u0C97\u0CB3\u0CC1."
    },
    icon: "leaf"
  }
];
var SUSTAINABLE_PRACTICES = [
  {
    id: "nutr-variety",
    category: "nutrition",
    title: { en: "Eat a variety of foods", hi: "\u0935\u093F\u0935\u093F\u0927 \u092A\u094D\u0930\u0915\u093E\u0930 \u0915\u0947 \u0916\u093E\u0926\u094D\u092F \u092A\u0926\u093E\u0930\u094D\u0925 \u0916\u093E\u090F\u0901", kn: "\u0CB5\u0CBF\u0CB5\u0CBF\u0CA7 \u0CB0\u0CC0\u0CA4\u0CBF\u0CAF \u0C86\u0CB9\u0CBE\u0CB0 \u0CB8\u0CC7\u0CB5\u0CBF\u0CB8\u0CBF" },
    summary: {
      en: "Different food groups provide different nutrients. Variety matters more than perfection.",
      hi: "\u0905\u0932\u0917-\u0905\u0932\u0917 \u0916\u093E\u0926\u094D\u092F \u0938\u092E\u0942\u0939 \u0905\u0932\u0917 \u092A\u094B\u0937\u0915 \u0924\u0924\u094D\u0935 \u0926\u0947\u0924\u0947 \u0939\u0948\u0902\u0964 \u092A\u0942\u0930\u094D\u0923\u0924\u093E \u0938\u0947 \u0905\u0927\u093F\u0915 \u0935\u093F\u0935\u093F\u0927\u0924\u093E \u092E\u0939\u0924\u094D\u0935\u092A\u0942\u0930\u094D\u0923 \u0939\u0948\u0964",
      kn: "\u0CAC\u0CC7\u0CB0\u0CC6 \u0CAC\u0CC7\u0CB0\u0CC6 \u0C86\u0CB9\u0CBE\u0CB0 \u0C97\u0CC1\u0C82\u0CAA\u0CC1\u0C97\u0CB3\u0CC1 \u0CAC\u0CC7\u0CB0\u0CC6 \u0CAA\u0CCB\u0CB7\u0C95\u0CBE\u0C82\u0CB6 \u0CA8\u0CC0\u0CA1\u0CC1\u0CA4\u0CCD\u0CA4\u0CB5\u0CC6. \u0CAA\u0CB0\u0CBF\u0CAA\u0CC2\u0CB0\u0CCD\u0CA3\u0CA4\u0CC6\u0C97\u0CBF\u0C82\u0CA4 \u0CB5\u0CC8\u0CB5\u0CBF\u0CA7\u0CCD\u0CAF\u0CA4\u0CC6 \u0CAE\u0CC1\u0C96\u0CCD\u0CAF."
    },
    why: "A varied diet improves the chance of meeting protein, fibre, vitamin and mineral needs without relying on supplements.",
    how: "Aim for several colours of vegetables and fruit across the week, rotate pulses and grains, and include a protein source at main meals.",
    examples: [
      "Add one extra vegetable to a familiar meal.",
      "Rotate between rice, roti, millets and oats across the week.",
      "Keep a fruit visible for a convenient snack."
    ],
    references: [REFERENCES.icmrNin, REFERENCES.whoHealthyDiet]
  },
  {
    id: "nutr-seasonal",
    category: "nutrition",
    title: { en: "Choose local and seasonal foods", hi: "\u0938\u094D\u0925\u093E\u0928\u0940\u092F \u0914\u0930 \u092E\u094C\u0938\u092E\u0940 \u092D\u094B\u091C\u0928 \u091A\u0941\u0928\u0947\u0902", kn: "\u0CB8\u0CCD\u0CA5\u0CB3\u0CC0\u0CAF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C95\u0CBE\u0CB2\u0CCB\u0C9A\u0CBF\u0CA4 \u0C86\u0CB9\u0CBE\u0CB0 \u0C86\u0CB0\u0CBF\u0CB8\u0CBF" },
    summary: {
      en: "Seasonal produce is often affordable, fresh and flavourful, and can reduce food miles.",
      hi: "\u092E\u094C\u0938\u092E\u0940 \u0909\u092A\u091C \u0905\u0915\u094D\u0938\u0930 \u0938\u0938\u094D\u0924\u0940, \u0924\u093E\u091C\u093C\u0940 \u0914\u0930 \u0938\u094D\u0935\u093E\u0926\u093F\u0937\u094D\u091F \u0939\u094B\u0924\u0940 \u0939\u0948 \u0914\u0930 \u092A\u0930\u093F\u0935\u0939\u0928 \u0938\u0947 \u091C\u0941\u0921\u093C\u093E \u092A\u094D\u0930\u092D\u093E\u0935 \u0915\u092E \u0915\u0930 \u0938\u0915\u0924\u0940 \u0939\u0948\u0964",
      kn: "\u0C95\u0CBE\u0CB2\u0CCB\u0C9A\u0CBF\u0CA4 \u0C89\u0CA4\u0CCD\u0CAA\u0CA8\u0CCD\u0CA8\u0C97\u0CB3\u0CC1 \u0CB8\u0CBE\u0CAE\u0CBE\u0CA8\u0CCD\u0CAF\u0CB5\u0CBE\u0C97\u0CBF \u0C95\u0CA1\u0CBF\u0CAE\u0CC6 \u0CAC\u0CC6\u0CB2\u0CC6, \u0CA4\u0CBE\u0C9C\u0CBE \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB0\u0CC1\u0C9A\u0CBF\u0C95\u0CB0; \u0CB8\u0CBE\u0C97\u0CA3\u0CC6\u0CAF \u0CAA\u0CB0\u0CBF\u0CA3\u0CBE\u0CAE\u0CB5\u0CA8\u0CCD\u0CA8\u0CC2 \u0C95\u0CA1\u0CBF\u0CAE\u0CC6 \u0CAE\u0CBE\u0CA1\u0CAC\u0CB9\u0CC1\u0CA6\u0CC1."
    },
    why: "Local seasonal foods support dietary variety and can be more sustainable and economical.",
    how: "Look at what is abundant in your local market, plan two or three meals around it, and freeze or share surplus instead of wasting it.",
    examples: [
      "Use monsoon greens in dal or sabzi.",
      "Choose mango or guava when in season rather than imported fruit.",
      "Buy small quantities of fresh produce more often."
    ],
    references: [REFERENCES.icmrNin]
  },
  {
    id: "nutr-waste",
    category: "nutrition",
    title: { en: "Reduce food waste", hi: "\u092D\u094B\u091C\u0928 \u0915\u0940 \u092C\u0930\u094D\u092C\u093E\u0926\u0940 \u0915\u092E \u0915\u0930\u0947\u0902", kn: "\u0C86\u0CB9\u0CBE\u0CB0 \u0CB5\u0CCD\u0CAF\u0CB0\u0CCD\u0CA5 \u0C95\u0CA1\u0CBF\u0CAE\u0CC6 \u0CAE\u0CBE\u0CA1\u0CBF" },
    summary: {
      en: "Plan portions, store food well and use leftovers safely.",
      hi: "\u092E\u093E\u0924\u094D\u0930\u093E \u0915\u0940 \u092F\u094B\u091C\u0928\u093E \u092C\u0928\u093E\u090F\u0901, \u092D\u094B\u091C\u0928 \u0920\u0940\u0915 \u0938\u0947 \u0930\u0916\u0947\u0902 \u0914\u0930 \u092C\u091A\u0947 \u092D\u094B\u091C\u0928 \u0915\u093E \u0938\u0941\u0930\u0915\u094D\u0937\u093F\u0924 \u0909\u092A\u092F\u094B\u0917 \u0915\u0930\u0947\u0902\u0964",
      kn: "\u0CAA\u0CCD\u0CB0\u0CAE\u0CBE\u0CA3 \u0CAF\u0CCB\u0C9C\u0CBF\u0CB8\u0CBF, \u0C86\u0CB9\u0CBE\u0CB0\u0CB5\u0CA8\u0CCD\u0CA8\u0CC1 \u0CB8\u0CB0\u0CBF\u0CAF\u0CBE\u0C97\u0CBF \u0CB8\u0C82\u0C97\u0CCD\u0CB0\u0CB9\u0CBF\u0CB8\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C89\u0CB3\u0CBF\u0CA6 \u0C86\u0CB9\u0CBE\u0CB0\u0CB5\u0CA8\u0CCD\u0CA8\u0CC1 \u0CB8\u0CC1\u0CB0\u0C95\u0CCD\u0CB7\u0CBF\u0CA4\u0CB5\u0CBE\u0C97\u0CBF \u0CAC\u0CB3\u0CB8\u0CBF."
    },
    why: "Food waste wastes money, water and nutrients. Safe handling also reduces food-borne illness.",
    how: "Check the fridge before shopping, cook realistic amounts, label leftovers with the date, and cool then refrigerate them promptly.",
    examples: [
      "Turn leftover rice into a quick vegetable dish the next day if stored safely.",
      "Use vegetable peels for compost where possible.",
      "Serve smaller portions first and take more if still hungry."
    ],
    precautions: "Do not eat leftovers that have been left at room temperature for long periods, smell unusual, or were not refrigerated promptly.",
    references: [REFERENCES.whoFoodSafety]
  },
  {
    id: "act-walk",
    category: "activity",
    title: { en: "Walk most days", hi: "\u0905\u0927\u093F\u0915\u093E\u0902\u0936 \u0926\u093F\u0928 \u091F\u0939\u0932\u0947\u0902", kn: "\u0CAC\u0CB9\u0CC1\u0CA4\u0CC7\u0C95 \u0CA6\u0CBF\u0CA8 \u0CA8\u0CA1\u0CC6\u0CAF\u0CBF\u0CB0\u0CBF" },
    summary: {
      en: "Walking is accessible, low-cost and easy to build into daily life.",
      hi: "\u091F\u0939\u0932\u0928\u093E \u0938\u0941\u0932\u092D, \u0915\u092E \u0916\u0930\u094D\u091A\u0940\u0932\u093E \u0914\u0930 \u0926\u0948\u0928\u093F\u0915 \u091C\u0940\u0935\u0928 \u092E\u0947\u0902 \u0936\u093E\u092E\u093F\u0932 \u0915\u0930\u0928\u093E \u0906\u0938\u093E\u0928 \u0939\u0948\u0964",
      kn: "\u0CA8\u0CA1\u0CBF\u0C97\u0CC6 \u0CB8\u0CC1\u0CB2\u0CAD, \u0C95\u0CA1\u0CBF\u0CAE\u0CC6 \u0CB5\u0CC6\u0C9A\u0CCD\u0C9A\u0CA6 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CA6\u0CBF\u0CA8\u0CA8\u0CBF\u0CA4\u0CCD\u0CAF\u0CA6 \u0C9C\u0CC0\u0CB5\u0CA8\u0CA6\u0CB2\u0CCD\u0CB2\u0CBF \u0CB8\u0CC7\u0CB0\u0CBF\u0CB8\u0CB2\u0CC1 \u0CB8\u0CC1\u0CB2\u0CAD."
    },
    why: "Regular walking supports cardiovascular fitness, mood and glucose regulation.",
    how: "Start with 10 minutes after a meal or a short walk to a nearby shop, then build gradually.",
    examples: ["Walk during a phone call.", "Get off one stop earlier.", "Take a 10-minute walk after lunch."],
    precautions: "Choose safe routes and supportive footwear; stop if you have chest pain or severe breathlessness.",
    references: [REFERENCES.whoActivity]
  },
  {
    id: "act-breaks",
    category: "activity",
    title: { en: "Break up long sitting", hi: "\u0932\u0902\u092C\u0947 \u0938\u092E\u092F \u0924\u0915 \u092C\u0948\u0920\u0928\u093E \u092C\u0940\u091A-\u092C\u0940\u091A \u092E\u0947\u0902 \u0924\u094B\u0921\u093C\u0947\u0902", kn: "\u0CA6\u0CC0\u0CB0\u0CCD\u0C98 \u0C95\u0CBE\u0CB2 \u0C95\u0CC1\u0CB3\u0CBF\u0CA4\u0CBF\u0CB0\u0CC1\u0CB5\u0CC1\u0CA6\u0CA8\u0CCD\u0CA8\u0CC1 \u0CAE\u0CA7\u0CCD\u0CAF\u0CC6 \u0CAE\u0CA7\u0CCD\u0CAF\u0CC6 \u0CAE\u0CC1\u0CB0\u0CBF\u0CAF\u0CBF\u0CB0\u0CBF" },
    summary: {
      en: "Stand, stretch or walk briefly every hour when possible.",
      hi: "\u091C\u092C \u0938\u0902\u092D\u0935 \u0939\u094B, \u0939\u0930 \u0918\u0902\u091F\u0947 \u0925\u094B\u0921\u093C\u093E \u0916\u0921\u093C\u0947 \u0939\u094B\u0902, \u0938\u094D\u091F\u094D\u0930\u0947\u091A \u0915\u0930\u0947\u0902 \u092F\u093E \u091A\u0932\u0947\u0902\u0964",
      kn: "\u0CB8\u0CBE\u0CA7\u0CCD\u0CAF\u0CB5\u0CBE\u0CA6\u0CBE\u0C97 \u0CAA\u0CCD\u0CB0\u0CA4\u0CBF \u0C97\u0C82\u0C9F\u0CC6\u0C97\u0CC6 \u0CB8\u0CCD\u0CB5\u0CB2\u0CCD\u0CAA \u0CA8\u0CBF\u0C82\u0CA4\u0CC1, \u0CB8\u0CCD\u0C9F\u0CCD\u0CB0\u0CC6\u0C9A\u0CCD \u0CAE\u0CBE\u0CA1\u0CBF \u0C85\u0CA5\u0CB5\u0CBE \u0CA8\u0CA1\u0CC6\u0CAF\u0CBF\u0CB0\u0CBF."
    },
    why: "Prolonged uninterrupted sitting is associated with poorer health outcomes; short breaks are practical.",
    how: "Use a timer or a reminder, drink water at your desk, and take the stairs for short trips.",
    examples: ["Stand during a phone call.", "Do five shoulder rolls each hour.", "Walk to refill your water bottle."],
    references: [REFERENCES.whoActivity]
  },
  {
    id: "act-strength",
    category: "activity",
    title: { en: "Include strength and mobility", hi: "\u0936\u0915\u094D\u0924\u093F \u0914\u0930 \u0932\u091A\u0940\u0932\u0947\u092A\u0928 \u0915\u094B \u0936\u093E\u092E\u093F\u0932 \u0915\u0930\u0947\u0902", kn: "\u0CB6\u0C95\u0CCD\u0CA4\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAE\u0CC6\u0CA6\u0CC1\u0C97\u0CCA\u0CB3\u0CCD\u0CB3\u0CC1\u0CB5\u0CBF\u0C95\u0CC6\u0CAF\u0CA8\u0CCD\u0CA8\u0CC1 \u0CB8\u0CC7\u0CB0\u0CBF\u0CB8\u0CBF" },
    summary: {
      en: "Two short strength sessions a week help muscles and bones; yoga or stretching supports mobility.",
      hi: "\u0938\u092A\u094D\u0924\u093E\u0939 \u092E\u0947\u0902 \u0926\u094B \u091B\u094B\u091F\u0947 \u0936\u0915\u094D\u0924\u093F \u0938\u0924\u094D\u0930 \u092E\u093E\u0902\u0938\u092A\u0947\u0936\u093F\u092F\u094B\u0902 \u0914\u0930 \u0939\u0921\u094D\u0921\u093F\u092F\u094B\u0902 \u0915\u0947 \u0932\u093F\u090F \u092E\u0926\u0926\u0917\u093E\u0930 \u0939\u0948\u0902; \u092F\u094B\u0917 \u092F\u093E \u0938\u094D\u091F\u094D\u0930\u0947\u091A\u093F\u0902\u0917 \u0932\u091A\u0940\u0932\u093E\u092A\u0928 \u092C\u0922\u093C\u093E\u0924\u0947 \u0939\u0948\u0902\u0964",
      kn: "\u0CB5\u0CBE\u0CB0\u0C95\u0CCD\u0C95\u0CC6 \u0C8E\u0CB0\u0CA1\u0CC1 \u0CB8\u0CA3\u0CCD\u0CA3 \u0CB6\u0C95\u0CCD\u0CA4\u0CBF \u0C85\u0CAD\u0CCD\u0CAF\u0CBE\u0CB8\u0C97\u0CB3\u0CC1 \u0CB8\u0CCD\u0CA8\u0CBE\u0CAF\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAE\u0CC2\u0CB3\u0CC6\u0C97\u0CB3\u0CBF\u0C97\u0CC6 \u0CB8\u0CB9\u0CBE\u0CAF; \u0CAF\u0CCB\u0C97 \u0C85\u0CA5\u0CB5\u0CBE \u0CB8\u0CCD\u0C9F\u0CCD\u0CB0\u0CC6\u0C9A\u0CBF\u0C82\u0C97\u0CCD \u0CAE\u0CC6\u0CA6\u0CC1\u0C97\u0CCA\u0CB3\u0CCD\u0CB3\u0CC1\u0CB5\u0CBF\u0C95\u0CC6\u0C97\u0CC6 \u0CB8\u0CB9\u0C95\u0CBE\u0CB0\u0CBF."
    },
    why: "Muscle-strengthening activity supports functional capacity and bone health, especially with ageing.",
    how: "Use body weight, resistance bands or household weights; learn safe technique and progress gradually.",
    examples: ["Chair squats.", "Wall push-ups.", "Gentle yoga or a 10-minute mobility routine."],
    precautions: "Seek guidance if you have joint or heart conditions, recent surgery or balance concerns.",
    references: [REFERENCES.whoActivity]
  },
  {
    id: "hyd-regular",
    category: "hydration",
    title: { en: "Sip regularly through the day", hi: "\u0926\u093F\u0928\u092D\u0930 \u0925\u094B\u0921\u093C\u093E-\u0925\u094B\u0921\u093C\u093E \u092A\u093E\u0928\u0940 \u092A\u093F\u090F\u0901", kn: "\u0CA6\u0CBF\u0CA8\u0CB5\u0CBF\u0CA1\u0CC0 \u0CB8\u0CCD\u0CB5\u0CB2\u0CCD\u0CAA \u0CB8\u0CCD\u0CB5\u0CB2\u0CCD\u0CAA \u0CA8\u0CC0\u0CB0\u0CC1 \u0C95\u0CC1\u0CA1\u0CBF\u0CAF\u0CBF\u0CB0\u0CBF" },
    summary: {
      en: "Keep water available and drink to thirst. Rigid litre targets are not necessary for everyone.",
      hi: "\u092A\u093E\u0928\u0940 \u0909\u092A\u0932\u092C\u094D\u0927 \u0930\u0916\u0947\u0902 \u0914\u0930 \u092A\u094D\u092F\u093E\u0938 \u0932\u0917\u0928\u0947 \u092A\u0930 \u092A\u093F\u090F\u0901\u0964 \u0938\u092D\u0940 \u0915\u0947 \u0932\u093F\u090F \u0915\u0920\u094B\u0930 \u0932\u0940\u091F\u0930 \u0932\u0915\u094D\u0937\u094D\u092F \u0906\u0935\u0936\u094D\u092F\u0915 \u0928\u0939\u0940\u0902 \u0939\u0948\u0964",
      kn: "\u0CA8\u0CC0\u0CB0\u0CA8\u0CCD\u0CA8\u0CC1 \u0CB2\u0CAD\u0CCD\u0CAF\u0CB5\u0CBE\u0C97\u0CBF\u0CA1\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAC\u0CBE\u0CAF\u0CBE\u0CB0\u0CBF\u0C95\u0CC6\u0C97\u0CC6 \u0C85\u0CA8\u0CC1\u0C97\u0CC1\u0CA3\u0CB5\u0CBE\u0C97\u0CBF \u0C95\u0CC1\u0CA1\u0CBF\u0CAF\u0CBF\u0CB0\u0CBF. \u0C8E\u0CB2\u0CCD\u0CB2\u0CB0\u0CBF\u0C97\u0CC2 \u0C95\u0CA0\u0CBF\u0CA3 \u0CB2\u0CC0\u0C9F\u0CB0\u0CCD \u0C97\u0CC1\u0CB0\u0CBF \u0C85\u0C97\u0CA4\u0CCD\u0CAF\u0CB5\u0CBF\u0CB2\u0CCD\u0CB2."
    },
    why: "Adequate fluid supports normal body functions; dehydration can cause headache, fatigue and confusion.",
    how: "Carry a bottle, drink with meals if comfortable, and drink more in heat or during exercise.",
    examples: ["Refill once at mid-morning.", "Drink a glass after a walk.", "Offer water with every family meal."],
    precautions: "Some medical conditions require fluid restriction; follow your clinician\u2019s advice.",
    references: [REFERENCES.whoWater]
  },
  {
    id: "hyd-summer",
    category: "hydration",
    title: { en: "Adjust fluids to heat", hi: "\u0917\u0930\u094D\u092E\u0940 \u092E\u0947\u0902 \u0924\u0930\u0932 \u092C\u0922\u093C\u093E\u090F\u0901", kn: "\u0CAC\u0CBF\u0CB8\u0CBF\u0CB2\u0CBF\u0CA8\u0CB2\u0CCD\u0CB2\u0CBF \u0CA6\u0CCD\u0CB0\u0CB5 \u0CB8\u0CC7\u0CB5\u0CA8\u0CC6 \u0CB9\u0CC6\u0C9A\u0CCD\u0C9A\u0CBF\u0CB8\u0CBF" },
    summary: {
      en: "Hot weather and sweating increase fluid needs. Watch for early signs of heat strain.",
      hi: "\u0917\u0930\u094D\u092E\u0940 \u0914\u0930 \u092A\u0938\u0940\u0928\u093E \u0924\u0930\u0932 \u0915\u0940 \u0906\u0935\u0936\u094D\u092F\u0915\u0924\u093E \u092C\u0922\u093C\u093E\u0924\u0947 \u0939\u0948\u0902\u0964 \u0917\u0930\u094D\u092E\u0940 \u0938\u0947 \u0925\u0915\u093E\u0928 \u0915\u0947 \u0936\u0941\u0930\u0941\u0906\u0924\u0940 \u0938\u0902\u0915\u0947\u0924\u094B\u0902 \u092A\u0930 \u0927\u094D\u092F\u093E\u0928 \u0926\u0947\u0902\u0964",
      kn: "\u0CAC\u0CBF\u0CB8\u0CBF\u0CB2\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAC\u0CC6\u0CB5\u0CB0\u0CC1 \u0CA6\u0CCD\u0CB0\u0CB5\u0CA6 \u0C85\u0C97\u0CA4\u0CCD\u0CAF\u0CB5\u0CA8\u0CCD\u0CA8\u0CC1 \u0CB9\u0CC6\u0C9A\u0CCD\u0C9A\u0CBF\u0CB8\u0CC1\u0CA4\u0CCD\u0CA4\u0CB5\u0CC6. \u0CB6\u0CBE\u0C96\u0CA6 \u0C86\u0CAF\u0CBE\u0CB8\u0CA6 \u0C86\u0CB0\u0C82\u0CAD\u0CBF\u0C95 \u0CB2\u0C95\u0CCD\u0CB7\u0CA3\u0C97\u0CB3\u0CA8\u0CCD\u0CA8\u0CC1 \u0C97\u0CAE\u0CA8\u0CBF\u0CB8\u0CBF."
    },
    why: "Heat illness is preventable, and hydration is a core part of prevention.",
    how: "Drink before you feel very thirsty, avoid strenuous work in peak heat, and rest in shade.",
    examples: ["Carry water to outdoor work.", "Drink buttermilk or water with meals.", "Check on older neighbours during a heatwave."],
    precautions: "Seek urgent help for confusion, fainting, hot dry skin or very high body temperature.",
    references: [REFERENCES.whoHeat, REFERENCES.mohfw]
  },
  {
    id: "sleep-schedule",
    category: "sleep",
    title: { en: "Keep a regular sleep schedule", hi: "\u0928\u0940\u0902\u0926 \u0915\u093E \u0938\u092E\u092F \u0928\u093F\u092F\u092E\u093F\u0924 \u0930\u0916\u0947\u0902", kn: "\u0CA8\u0CBF\u0CA6\u0CCD\u0CB0\u0CC6\u0CAF \u0CB8\u0CAE\u0CAF\u0CB5\u0CA8\u0CCD\u0CA8\u0CC1 \u0CA8\u0CBF\u0CAF\u0CAE\u0CBF\u0CA4\u0CB5\u0CBE\u0C97\u0CBF\u0CA1\u0CBF" },
    summary: {
      en: "Going to bed and waking at similar times helps your body clock.",
      hi: "\u0932\u0917\u092D\u0917 \u090F\u0915 \u0939\u0940 \u0938\u092E\u092F \u0938\u094B\u0928\u0947 \u0914\u0930 \u091C\u093E\u0917\u0928\u0947 \u0938\u0947 \u0936\u0930\u0940\u0930 \u0915\u0940 \u0906\u0902\u0924\u0930\u093F\u0915 \u0918\u0921\u093C\u0940 \u0915\u094B \u092E\u0926\u0926 \u092E\u093F\u0932\u0924\u0940 \u0939\u0948\u0964",
      kn: "\u0CB8\u0CB0\u0CBF\u0CB8\u0CC1\u0CAE\u0CBE\u0CB0\u0CC1 \u0C92\u0C82\u0CA6\u0CC7 \u0CB8\u0CAE\u0CAF\u0C95\u0CCD\u0C95\u0CC6 \u0CAE\u0CB2\u0C97\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C8E\u0CA6\u0CCD\u0CA6\u0CB0\u0CC6 \u0CA6\u0CC7\u0CB9\u0CA6 \u0C92\u0CB3\u0C97\u0CBF\u0CA8 \u0C97\u0CA1\u0CBF\u0CAF\u0CBE\u0CB0\u0C95\u0CCD\u0C95\u0CC6 \u0CB8\u0CB9\u0CBE\u0CAF."
    },
    why: "Regular sleep timing is linked with better sleep quality and daytime functioning.",
    how: "Choose a realistic bedtime, set a wind-down alarm, and keep weekend changes small.",
    examples: ["Dim lights 30 minutes before bed.", "Keep a consistent wake-up alarm.", "Plan tomorrow before bed to reduce worry."],
    references: [REFERENCES.aasm]
  },
  {
    id: "sleep-environment",
    category: "sleep",
    title: { en: "Create a restful sleep environment", hi: "\u0906\u0930\u093E\u092E\u0926\u093E\u092F\u0915 \u0928\u0940\u0902\u0926 \u0915\u093E \u0935\u093E\u0924\u093E\u0935\u0930\u0923 \u092C\u0928\u093E\u090F\u0901", kn: "\u0C86\u0CB0\u0CBE\u0CAE\u0CA6\u0CBE\u0CAF\u0C95 \u0CA8\u0CBF\u0CA6\u0CCD\u0CB0\u0CBE \u0CB5\u0CBE\u0CA4\u0CBE\u0CB5\u0CB0\u0CA3 \u0CA8\u0CBF\u0CB0\u0CCD\u0CAE\u0CBF\u0CB8\u0CBF" },
    summary: {
      en: "A dark, quiet and comfortable room supports sleep.",
      hi: "\u0905\u0902\u0927\u0947\u0930\u093E, \u0936\u093E\u0902\u0924 \u0914\u0930 \u0906\u0930\u093E\u092E\u0926\u093E\u092F\u0915 \u0915\u092E\u0930\u093E \u0928\u0940\u0902\u0926 \u092E\u0947\u0902 \u0938\u0939\u093E\u092F\u0915 \u0939\u094B\u0924\u093E \u0939\u0948\u0964",
      kn: "\u0C95\u0CA4\u0CCD\u0CA4\u0CB2\u0CC6, \u0CB6\u0CBE\u0C82\u0CA4 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C86\u0CB0\u0CBE\u0CAE\u0CA6\u0CBE\u0CAF\u0C95 \u0C95\u0CCA\u0CA0\u0CA1\u0CBF \u0CA8\u0CBF\u0CA6\u0CCD\u0CB0\u0CC6\u0C97\u0CC6 \u0CB8\u0CB9\u0C95\u0CBE\u0CB0\u0CBF."
    },
    why: "Environmental comfort reduces sleep disruption.",
    how: "Reduce light and noise, keep the room ventilated, and reserve the bed mostly for sleep.",
    examples: ["Use curtains or an eye mask.", "Keep the phone outside arm\u2019s reach.", "Lower room temperature if too warm."],
    references: [REFERENCES.aasm]
  },
  {
    id: "sleep-screens",
    category: "sleep",
    title: { en: "Ease off screens before bed", hi: "\u0938\u094B\u0928\u0947 \u0938\u0947 \u092A\u0939\u0932\u0947 \u0938\u094D\u0915\u094D\u0930\u0940\u0928 \u0915\u092E \u0915\u0930\u0947\u0902", kn: "\u0CAE\u0CB2\u0C97\u0CC1\u0CB5 \u0CAE\u0CCA\u0CA6\u0CB2\u0CC1 \u0CB8\u0CCD\u0C95\u0CCD\u0CB0\u0CC0\u0CA8\u0CCD \u0C95\u0CA1\u0CBF\u0CAE\u0CC6 \u0CAE\u0CBE\u0CA1\u0CBF" },
    summary: {
      en: "Less stimulating screen time before bed can make wind-down easier.",
      hi: "\u0938\u094B\u0928\u0947 \u0938\u0947 \u092A\u0939\u0932\u0947 \u0915\u092E \u0909\u0924\u094D\u0924\u0947\u091C\u0915 \u0938\u094D\u0915\u094D\u0930\u0940\u0928 \u0938\u092E\u092F \u0935\u093F\u0936\u094D\u0930\u093E\u092E \u0906\u0938\u093E\u0928 \u092C\u0928\u093E \u0938\u0915\u0924\u093E \u0939\u0948\u0964",
      kn: "\u0CAE\u0CB2\u0C97\u0CC1\u0CB5 \u0CAE\u0CCA\u0CA6\u0CB2\u0CC1 \u0C95\u0CA1\u0CBF\u0CAE\u0CC6 \u0C89\u0CA4\u0CCD\u0CA4\u0CC7\u0C9C\u0C95 \u0CB8\u0CCD\u0C95\u0CCD\u0CB0\u0CC0\u0CA8\u0CCD \u0CB8\u0CAE\u0CAF\u0CB5\u0CC1 \u0CB5\u0CBF\u0CB6\u0CCD\u0CB0\u0CBE\u0C82\u0CA4\u0CBF\u0CAF\u0CA8\u0CCD\u0CA8\u0CC1 \u0CB8\u0CC1\u0CB2\u0CAD\u0C97\u0CCA\u0CB3\u0CBF\u0CB8\u0CAC\u0CB9\u0CC1\u0CA6\u0CC1."
    },
    why: "Screens can delay sleep through light, content and time displacement.",
    how: "Set a screen cut-off, use night mode, and replace scrolling with reading or quiet music.",
    examples: ["Charge the phone away from the bed.", "Set an app timer.", "Read a few pages of a book."],
    references: [REFERENCES.aasm]
  },
  {
    id: "mind-pause",
    category: "mental",
    title: { en: "Take a deliberate pause", hi: "\u091C\u093E\u0928\u092C\u0942\u091D\u0915\u0930 \u0935\u093F\u0930\u093E\u092E \u0932\u0947\u0902", kn: "\u0C89\u0CA6\u0CCD\u0CA6\u0CC7\u0CB6\u0CAA\u0CC2\u0CB0\u0CCD\u0CB5\u0C95 \u0CB5\u0CBF\u0CB0\u0CBE\u0CAE \u0CA4\u0CC6\u0C97\u0CC6\u0CA6\u0CC1\u0C95\u0CCA\u0CB3\u0CCD\u0CB3\u0CBF" },
    summary: {
      en: "A short pause can interrupt a cycle of stress and rushed activity.",
      hi: "\u0925\u094B\u0921\u093C\u093E \u0935\u093F\u0930\u093E\u092E \u0924\u0928\u093E\u0935 \u0914\u0930 \u091C\u0932\u094D\u0926\u092C\u093E\u091C\u0940 \u0915\u0947 \u091A\u0915\u094D\u0930 \u0915\u094B \u0924\u094B\u0921\u093C \u0938\u0915\u0924\u093E \u0939\u0948\u0964",
      kn: "\u0CB8\u0CA3\u0CCD\u0CA3 \u0CB5\u0CBF\u0CB0\u0CBE\u0CAE\u0CB5\u0CC1 \u0C92\u0CA4\u0CCD\u0CA4\u0CA1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C86\u0CA4\u0CC1\u0CB0\u0CA6 \u0C9A\u0C95\u0CCD\u0CB0\u0CB5\u0CA8\u0CCD\u0CA8\u0CC1 \u0CAE\u0CC1\u0CB0\u0CBF\u0CAF\u0CAC\u0CB9\u0CC1\u0CA6\u0CC1."
    },
    why: "Brief calming practices can support emotional regulation.",
    how: "Step away, breathe slowly, notice your surroundings, and return with one clear next step.",
    examples: ["Take three slow breaths before a meeting.", "Walk outside for five minutes.", "Make a cup of tea without multitasking."],
    precautions: "If low mood, anxiety or distress is persistent or affecting daily life, seek professional support.",
    references: [REFERENCES.whoMentalHealth]
  },
  {
    id: "mind-connect",
    category: "mental",
    title: { en: "Stay connected", hi: "\u0905\u092A\u0928\u094B\u0902 \u0938\u0947 \u091C\u0941\u0921\u093C\u0947 \u0930\u0939\u0947\u0902", kn: "\u0C86\u0CA4\u0CCD\u0CAE\u0CC0\u0CAF\u0CB0\u0CCA\u0C82\u0CA6\u0CBF\u0C97\u0CC6 \u0CB8\u0C82\u0CAA\u0CB0\u0CCD\u0C95 \u0C87\u0CB0\u0CBF\u0CB8\u0CBF" },
    summary: {
      en: "Regular contact with people you trust is part of health, not an extra.",
      hi: "\u0935\u093F\u0936\u094D\u0935\u0938\u0928\u0940\u092F \u0932\u094B\u0917\u094B\u0902 \u0938\u0947 \u0928\u093F\u092F\u092E\u093F\u0924 \u0938\u0902\u092A\u0930\u094D\u0915 \u0938\u094D\u0935\u093E\u0938\u094D\u0925\u094D\u092F \u0915\u093E \u0939\u093F\u0938\u094D\u0938\u093E \u0939\u0948, \u0905\u0924\u093F\u0930\u093F\u0915\u094D\u0924 \u0915\u093E\u0930\u094D\u092F \u0928\u0939\u0940\u0902\u0964",
      kn: "\u0CA8\u0C82\u0CAC\u0CBF\u0C95\u0CC6\u0CAF \u0C9C\u0CA8\u0CB0\u0CCA\u0C82\u0CA6\u0CBF\u0C97\u0CC6 \u0CA8\u0CBF\u0CAF\u0CAE\u0CBF\u0CA4 \u0CB8\u0C82\u0CAA\u0CB0\u0CCD\u0C95 \u0C86\u0CB0\u0CCB\u0C97\u0CCD\u0CAF\u0CA6 \u0CAD\u0CBE\u0C97, \u0CB9\u0CC6\u0C9A\u0CCD\u0C9A\u0CC1\u0CB5\u0CB0\u0CBF \u0C95\u0CC6\u0CB2\u0CB8\u0CB5\u0CB2\u0CCD\u0CB2."
    },
    why: "Social connection is associated with better mental and physical health.",
    how: "Schedule a short call, share a meal, or check in with someone who may be lonely.",
    examples: ["Call a family member weekly.", "Walk with a neighbour.", "Join a local group or class."],
    references: [REFERENCES.whoMentalHealth]
  },
  {
    id: "mind-selfkindness",
    category: "mental",
    title: { en: "Drop the guilt around health habits", hi: "\u0938\u094D\u0935\u093E\u0938\u094D\u0925\u094D\u092F \u0906\u0926\u0924\u094B\u0902 \u0915\u0947 \u092C\u093E\u0930\u0947 \u092E\u0947\u0902 \u0905\u092A\u0930\u093E\u0927-\u092D\u093E\u0935 \u091B\u094B\u0921\u093C\u0947\u0902", kn: "\u0C86\u0CB0\u0CCB\u0C97\u0CCD\u0CAF \u0C85\u0CAD\u0CCD\u0CAF\u0CBE\u0CB8\u0C97\u0CB3 \u0CAC\u0C97\u0CCD\u0C97\u0CC6 \u0C85\u0CAA\u0CB0\u0CBE\u0CA7 \u0CAD\u0CBE\u0CB5 \u0CAC\u0CBF\u0CA1\u0CBF" },
    summary: {
      en: "Missing a habit is normal. Restart with the next small step instead of punishing yourself.",
      hi: "\u0915\u094B\u0908 \u0906\u0926\u0924 \u091B\u0942\u091F \u091C\u093E\u0928\u093E \u0938\u093E\u092E\u093E\u0928\u094D\u092F \u0939\u0948\u0964 \u0916\u0941\u0926 \u0915\u094B \u0926\u0902\u0921\u093F\u0924 \u0915\u0930\u0928\u0947 \u0915\u0947 \u092C\u091C\u093E\u092F \u0905\u0917\u0932\u0947 \u091B\u094B\u091F\u0947 \u0915\u0926\u092E \u0938\u0947 \u092B\u093F\u0930 \u0936\u0941\u0930\u0942 \u0915\u0930\u0947\u0902\u0964",
      kn: "\u0C85\u0CAD\u0CCD\u0CAF\u0CBE\u0CB8 \u0CA4\u0CAA\u0CCD\u0CAA\u0CC1\u0CB5\u0CC1\u0CA6\u0CC1 \u0CB8\u0CB9\u0C9C. \u0CA8\u0CBF\u0CAE\u0CCD\u0CAE\u0CA8\u0CCD\u0CA8\u0CC1 \u0CB6\u0CBF\u0C95\u0CCD\u0CB7\u0CBF\u0CB8\u0CBF\u0C95\u0CCA\u0CB3\u0CCD\u0CB3\u0CC1\u0CB5 \u0CAC\u0CA6\u0CB2\u0CC1 \u0CAE\u0CC1\u0C82\u0CA6\u0CBF\u0CA8 \u0CB8\u0CA3\u0CCD\u0CA3 \u0CB9\u0CC6\u0C9C\u0CCD\u0C9C\u0CC6\u0CAF\u0CBF\u0C82\u0CA6 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC6 \u0C86\u0CB0\u0C82\u0CAD\u0CBF\u0CB8\u0CBF."
    },
    why: "Guilt and all-or-nothing thinking make long-term habits harder to maintain.",
    how: "Notice the thought, choose one small action now, and focus on patterns over weeks rather than a single day.",
    examples: ["Drink a glass of water after a missed walk.", "Plan a simple next meal.", "Write down one thing that went well."],
    references: [REFERENCES.whoMentalHealth]
  },
  {
    id: "env-bottle",
    category: "environment",
    title: { en: "Carry a reusable water bottle", hi: "\u092A\u0941\u0928\u0903 \u0909\u092A\u092F\u094B\u0917 \u092F\u094B\u0917\u094D\u092F \u092A\u093E\u0928\u0940 \u0915\u0940 \u092C\u094B\u0924\u0932 \u0930\u0916\u0947\u0902", kn: "\u0CAE\u0CA4\u0CCD\u0CA4\u0CC6 \u0CAC\u0CB3\u0CB8\u0CAC\u0CB9\u0CC1\u0CA6\u0CBE\u0CA6 \u0CA8\u0CC0\u0CB0\u0CBF\u0CA8 \u0CAC\u0CBE\u0C9F\u0CB2\u0CBF \u0C87\u0C9F\u0CCD\u0C9F\u0CC1\u0C95\u0CCA\u0CB3\u0CCD\u0CB3\u0CBF" },
    summary: {
      en: "A reusable bottle supports hydration and reduces single-use plastic.",
      hi: "\u092A\u0941\u0928\u0903 \u0909\u092A\u092F\u094B\u0917 \u0935\u093E\u0932\u0940 \u092C\u094B\u0924\u0932 \u091C\u0932 \u0938\u0902\u0924\u0941\u0932\u0928 \u092E\u0947\u0902 \u092E\u0926\u0926 \u0915\u0930\u0924\u0940 \u0939\u0948 \u0914\u0930 \u090F\u0915\u0932-\u0909\u092A\u092F\u094B\u0917 \u092A\u094D\u0932\u093E\u0938\u094D\u091F\u093F\u0915 \u0915\u092E \u0915\u0930\u0924\u0940 \u0939\u0948\u0964",
      kn: "\u0CAE\u0CA4\u0CCD\u0CA4\u0CC6 \u0CAC\u0CB3\u0CB8\u0CC1\u0CB5 \u0CAC\u0CBE\u0C9F\u0CB2\u0CBF \u0C9C\u0CB2 \u0CB8\u0CAE\u0CA4\u0CCB\u0CB2\u0CA8\u0C95\u0CCD\u0C95\u0CC6 \u0CB8\u0CB9\u0CBE\u0CAF \u0CAE\u0CBE\u0CA1\u0CC1\u0CA4\u0CCD\u0CA4\u0CA6\u0CC6 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C92\u0C82\u0CA6\u0CC7 \u0CAC\u0CB3\u0C95\u0CC6\u0CAF \u0CAA\u0CCD\u0CB2\u0CBE\u0CB8\u0CCD\u0C9F\u0CBF\u0C95\u0CCD \u0C95\u0CA1\u0CBF\u0CAE\u0CC6 \u0CAE\u0CBE\u0CA1\u0CC1\u0CA4\u0CCD\u0CA4\u0CA6\u0CC6."
    },
    why: "It makes regular drinking convenient while reducing waste.",
    how: "Wash the bottle daily, keep it where you can see it, and refill from safe water.",
    examples: ["Keep one at work and one at home.", "Rinse with hot water and dry fully.", "Use a bottle with millilitre markings."],
    references: [REFERENCES.whoWater]
  },
  {
    id: "env-packaging",
    category: "environment",
    title: { en: "Choose less packaging where practical", hi: "\u091C\u0939\u093E\u0901 \u0938\u0902\u092D\u0935 \u0939\u094B \u0915\u092E \u092A\u0948\u0915\u0947\u091C\u093F\u0902\u0917 \u091A\u0941\u0928\u0947\u0902", kn: "\u0CB8\u0CBE\u0CA7\u0CCD\u0CAF\u0CB5\u0CBE\u0CA6\u0CB2\u0CCD\u0CB2\u0CBF \u0C95\u0CA1\u0CBF\u0CAE\u0CC6 \u0CAA\u0CCD\u0CAF\u0CBE\u0C95\u0CC7\u0C9C\u0CBF\u0C82\u0C97\u0CCD \u0C86\u0CB0\u0CBF\u0CB8\u0CBF" },
    summary: {
      en: "Small purchasing choices can reduce household waste.",
      hi: "\u091B\u094B\u091F\u0947 \u0916\u0930\u0940\u0926 \u0928\u093F\u0930\u094D\u0923\u092F \u0918\u0930\u0947\u0932\u0942 \u0915\u091A\u0930\u093E \u0915\u092E \u0915\u0930 \u0938\u0915\u0924\u0947 \u0939\u0948\u0902\u0964",
      kn: "\u0CB8\u0CA3\u0CCD\u0CA3 \u0C96\u0CB0\u0CC0\u0CA6\u0CBF \u0C86\u0CAF\u0CCD\u0C95\u0CC6\u0C97\u0CB3\u0CC1 \u0CAE\u0CA8\u0CC6\u0CAF \u0CA4\u0CCD\u0CAF\u0CBE\u0C9C\u0CCD\u0CAF\u0CB5\u0CA8\u0CCD\u0CA8\u0CC1 \u0C95\u0CA1\u0CBF\u0CAE\u0CC6 \u0CAE\u0CBE\u0CA1\u0CAC\u0CB9\u0CC1\u0CA6\u0CC1."
    },
    why: "Less packaging reduces plastic and energy use; buying realistic quantities also cuts food waste.",
    how: "Prefer loose produce, larger refill packs where suitable, and reusable bags.",
    examples: ["Take a cloth bag to the market.", "Buy staples in refill packs.", "Avoid unnecessary cutlery with deliveries."],
    references: [REFERENCES.whoFoodSafety]
  },
  {
    id: "env-compost",
    category: "environment",
    title: { en: "Compost what you can", hi: "\u091C\u093F\u0924\u0928\u093E \u0938\u0902\u092D\u0935 \u0939\u094B \u0915\u092E\u094D\u092A\u094B\u0938\u094D\u091F \u092C\u0928\u093E\u090F\u0901", kn: "\u0CB8\u0CBE\u0CA7\u0CCD\u0CAF\u0CB5\u0CBE\u0CA6\u0CB7\u0CCD\u0C9F\u0CC1 \u0C95\u0CBE\u0C82\u0CAA\u0CCB\u0CB8\u0CCD\u0C9F\u0CCD \u0CAE\u0CBE\u0CA1\u0CBF" },
    summary: {
      en: "Fruit and vegetable scraps can become compost instead of landfill waste.",
      hi: "\u092B\u0932-\u0938\u092C\u094D\u091C\u093F\u092F\u094B\u0902 \u0915\u0947 \u091B\u093F\u0932\u0915\u0947 \u0915\u091A\u0930\u0947 \u0915\u0947 \u092C\u091C\u093E\u092F \u0916\u093E\u0926 \u092C\u0928 \u0938\u0915\u0924\u0947 \u0939\u0948\u0902\u0964",
      kn: "\u0CB9\u0CA3\u0CCD\u0CA3\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CA4\u0CB0\u0C95\u0CBE\u0CB0\u0CBF \u0CA4\u0CCD\u0CAF\u0CBE\u0C9C\u0CCD\u0CAF \u0CB2\u0CCD\u0CAF\u0CBE\u0C82\u0CA1\u0CCD\u200C\u0CAB\u0CBF\u0CB2\u0CCD \u0CAC\u0CA6\u0CB2\u0CC1 \u0C97\u0CCA\u0CAC\u0CCD\u0CAC\u0CB0\u0CB5\u0CBE\u0C97\u0CAC\u0CB9\u0CC1\u0CA6\u0CC1."
    },
    why: "Composting returns nutrients to soil and reduces methane from landfilled food waste.",
    how: "Separate raw vegetable scraps, keep the bin covered and balanced, and follow local waste rules.",
    examples: ["Keep a small covered compost bin.", "Add dry leaves or shredded paper.", "Use finished compost for plants."],
    precautions: "Do not compost meat, dairy or oily cooked food in a simple home bin; avoid attracting pests.",
    references: [REFERENCES.whoFoodSafety]
  }
];
var RITUCHARYA = [
  {
    season: "summer",
    title: { en: "Summer (Grishma)", hi: "\u0917\u094D\u0930\u0940\u0937\u094D\u092E \u090B\u0924\u0941", kn: "\u0C97\u0CCD\u0CB0\u0CC0\u0CB7\u0CCD\u0CAE \u0C8B\u0CA4\u0CC1" },
    months: "Roughly March\u2013June in most of India",
    summary: {
      en: "Heat and fluid loss are the main concerns. Favour hydration, light meals and cooler times for activity.",
      hi: "\u0917\u0930\u094D\u092E\u0940 \u0914\u0930 \u0924\u0930\u0932 \u0915\u0940 \u0915\u092E\u0940 \u092E\u0941\u0916\u094D\u092F \u091A\u093F\u0902\u0924\u093E \u0939\u0948\u0902\u0964 \u091C\u0932 \u0938\u0902\u0924\u0941\u0932\u0928, \u0939\u0932\u094D\u0915\u0947 \u092D\u094B\u091C\u0928 \u0914\u0930 \u0920\u0902\u0921\u0947 \u0938\u092E\u092F \u092E\u0947\u0902 \u0917\u0924\u093F\u0935\u093F\u0927\u093F \u092A\u0930 \u0927\u094D\u092F\u093E\u0928 \u0926\u0947\u0902\u0964",
      kn: "\u0CAC\u0CBF\u0CB8\u0CBF\u0CB2\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CA6\u0CCD\u0CB0\u0CB5 \u0CA8\u0CB7\u0CCD\u0C9F \u0CAE\u0CC1\u0C96\u0CCD\u0CAF \u0C95\u0CBE\u0CB3\u0C9C\u0CBF. \u0C9C\u0CB2 \u0CB8\u0CAE\u0CA4\u0CCB\u0CB2\u0CA8, \u0CB9\u0C97\u0CC1\u0CB0 \u0C86\u0CB9\u0CBE\u0CB0 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CA4\u0C82\u0CAA\u0CBE\u0CA6 \u0CB8\u0CAE\u0CAF\u0CA6\u0CB2\u0CCD\u0CB2\u0CBF \u0C9A\u0C9F\u0CC1\u0CB5\u0C9F\u0CBF\u0C95\u0CC6\u0C97\u0CC6 \u0C86\u0CA6\u0CCD\u0CAF\u0CA4\u0CC6 \u0CA8\u0CC0\u0CA1\u0CBF."
    },
    characteristics: "High temperatures, strong sun, dry winds in some regions and sweating. Heat can build up indoors as well as outdoors.",
    challenges: ["Dehydration and heat exhaustion", "Loss of appetite", "Skin irritation and heat rash", "Poor sleep in hot rooms", "Food spoilage in unrefrigerated conditions"],
    foods: [
      "Water-rich vegetables: cucumber, bottle gourd, ridge gourd, tomato.",
      "Fruits: watermelon, muskmelon, mango (in moderation), oranges, guava.",
      "Curd, buttermilk, coconut water and plain water.",
      "Light dal, rice, roti and steamed vegetables.",
      "Avoid heavy fried meals in the hottest part of the day."
    ],
    hydration: "Drink water regularly through the day; thirst is a useful guide but older adults may need reminders. Buttermilk and coconut water can add variety. Avoid sugary drinks and excessive caffeine.",
    activity: "Exercise in early morning or evening. Reduce intensity in extreme heat, rest in shade, and avoid outdoor work during peak afternoon heat.",
    sleep: "Keep the bedroom ventilated and use light bedding. A cool shower before bed may help comfort, but avoid very cold water if it disturbs you.",
    hygiene: ["Bathe regularly to reduce sweat and heat rash.", "Wash fruits and vegetables with safe water.", "Refrigerate cooked food promptly.", "Wash hands before eating."],
    precautions: ["Watch for confusion, fainting, hot dry skin or very high body temperature \u2014 seek urgent medical help.", "Never leave children or older adults in a parked vehicle.", "Check on people who live alone during heatwaves."],
    traditional: "Ayurvedic ritucharya for grishma emphasises cooling foods, sweet and watery tastes, light meals, minimal exertion and rest during the hottest hours. These are traditional frameworks and should be adapted to the individual.",
    modern: "Public-health guidance for heat focuses on hydration, avoiding heat exposure, cooling and recognising heat illness. Food safety becomes especially important as temperatures rise.",
    references: [REFERENCES.whoHeat, REFERENCES.mohfw, REFERENCES.icmrNin, REFERENCES.ayush]
  },
  {
    season: "monsoon",
    title: { en: "Monsoon (Varsha)", hi: "\u0935\u0930\u094D\u0937\u093E \u090B\u0924\u0941", kn: "\u0CAE\u0CB3\u0CC6\u0C97\u0CBE\u0CB2" },
    months: "Roughly June\u2013September, varying by region",
    summary: {
      en: "Humidity and water contamination raise food- and mosquito-related risks. Focus on hygiene and safe water.",
      hi: "\u0928\u092E\u0940 \u0914\u0930 \u0926\u0942\u0937\u093F\u0924 \u092A\u093E\u0928\u0940 \u092D\u094B\u091C\u0928 \u0935 \u092E\u091A\u094D\u091B\u0930 \u0938\u0947 \u091C\u0941\u0921\u093C\u0947 \u091C\u094B\u0916\u093F\u092E \u092C\u0922\u093C\u093E\u0924\u0947 \u0939\u0948\u0902\u0964 \u0938\u094D\u0935\u091A\u094D\u091B\u0924\u093E \u0914\u0930 \u0938\u0941\u0930\u0915\u094D\u0937\u093F\u0924 \u092A\u093E\u0928\u0940 \u092A\u0930 \u0927\u094D\u092F\u093E\u0928 \u0926\u0947\u0902\u0964",
      kn: "\u0CA4\u0CC7\u0CB5\u0CBE\u0C82\u0CB6 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C95\u0CB2\u0CC1\u0CB7\u0CBF\u0CA4 \u0CA8\u0CC0\u0CB0\u0CC1 \u0C86\u0CB9\u0CBE\u0CB0 \u0CB9\u0CBE\u0C97\u0CC2 \u0CB8\u0CCA\u0CB3\u0CCD\u0CB3\u0CC6 \u0CB8\u0C82\u0CAC\u0C82\u0CA7\u0CBF\u0CA4 \u0C85\u0CAA\u0CBE\u0CAF \u0CB9\u0CC6\u0C9A\u0CCD\u0C9A\u0CBF\u0CB8\u0CC1\u0CA4\u0CCD\u0CA4\u0CB5\u0CC6. \u0CB8\u0CCD\u0CB5\u0C9A\u0CCD\u0C9B\u0CA4\u0CC6 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB8\u0CC1\u0CB0\u0C95\u0CCD\u0CB7\u0CBF\u0CA4 \u0CA8\u0CC0\u0CB0\u0CBF\u0C97\u0CC6 \u0C97\u0CAE\u0CA8 \u0CA8\u0CC0\u0CA1\u0CBF."
    },
    characteristics: "Rain, high humidity, stagnant water and occasional flooding. Vegetables may spoil faster and water sources can become contaminated.",
    challenges: ["Water-borne infections", "Mosquito breeding", "Fungal skin problems", "Food spoilage", "Respiratory infections in crowded indoor spaces"],
    foods: [
      "Freshly cooked, warm meals; reheat leftovers thoroughly.",
      "Well-washed and, where appropriate, peeled fruit and vegetables.",
      "Cooked seasonal gourds, leafy greens from clean sources, pulses and rice.",
      "Warm soups and khichdi can be comforting.",
      "Avoid cut fruit and uncovered street food if hygiene is uncertain."
    ],
    hydration: "Use boiled, filtered or otherwise safe water. Carry your own water when travelling. Avoid ice from uncertain sources.",
    activity: "Indoor walking, yoga and body-weight exercise are practical on rainy days. Keep floors dry to prevent slips.",
    sleep: "Reduce dampness with ventilation and dry bedding. Use mosquito nets or screens where mosquitoes are present.",
    hygiene: ["Wash hands frequently, especially before food and after using the toilet.", "Empty stagnant water around the home weekly.", "Keep food covered and refrigerate promptly.", "Dry feet and skin folds after getting wet."],
    precautions: ["Do not walk barefoot in flood water.", "Seek medical advice for persistent fever \u2014 do not self-medicate with antibiotics.", "Use mosquito precautions, especially in the evening and night."],
    traditional: "Ritucharya for varsha traditionally recommends warm, light, easily digestible food, boiled water, avoiding dampness and protecting digestion during the rainy season.",
    modern: "Evidence-based monsoon guidance centres on safe water, hand hygiene, food safety and mosquito control. Fever with warning signs needs clinical assessment, not AI diagnosis.",
    references: [REFERENCES.whoFoodSafety, REFERENCES.whoDengue, REFERENCES.whoIpc, REFERENCES.ncdc, REFERENCES.ayush]
  },
  {
    season: "autumn",
    title: { en: "Autumn (Sharad)", hi: "\u0936\u0930\u0926 \u090B\u0924\u0941", kn: "\u0CB6\u0CB0\u0CA6\u0CCD \u0C8B\u0CA4\u0CC1" },
    months: "Roughly September\u2013November",
    summary: {
      en: "Humidity falls and evenings cool. Build a stable routine and include seasonal fruit and vegetables.",
      hi: "\u0928\u092E\u0940 \u0915\u092E \u0939\u094B\u0924\u0940 \u0939\u0948 \u0914\u0930 \u0936\u093E\u092E \u0920\u0902\u0921\u0940 \u0939\u094B\u0928\u0947 \u0932\u0917\u0924\u0940 \u0939\u0948\u0964 \u0928\u093F\u092F\u092E\u093F\u0924 \u0926\u093F\u0928\u091A\u0930\u094D\u092F\u093E \u0914\u0930 \u092E\u094C\u0938\u092E\u0940 \u092B\u0932-\u0938\u092C\u094D\u091C\u093F\u092F\u093E\u0901 \u0936\u093E\u092E\u093F\u0932 \u0915\u0930\u0947\u0902\u0964",
      kn: "\u0CA4\u0CC7\u0CB5\u0CBE\u0C82\u0CB6 \u0C95\u0CA1\u0CBF\u0CAE\u0CC6\u0CAF\u0CBE\u0C97\u0CBF \u0CB8\u0C82\u0C9C\u0CC6 \u0CA4\u0C82\u0CAA\u0CBE\u0C97\u0CC1\u0CA4\u0CCD\u0CA4\u0CA6\u0CC6. \u0CB8\u0CCD\u0CA5\u0CBF\u0CB0 \u0CA6\u0CBF\u0CA8\u0C9A\u0CB0\u0CCD\u0CAF\u0CC6 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C95\u0CBE\u0CB2\u0CCB\u0C9A\u0CBF\u0CA4 \u0CB9\u0CA3\u0CCD\u0CA3\u0CC1-\u0CA4\u0CB0\u0C95\u0CBE\u0CB0\u0CBF \u0CB8\u0CC7\u0CB0\u0CBF\u0CB8\u0CBF."
    },
    characteristics: "Clear skies, lower humidity, cooler nights and seasonal produce such as guava and citrus in many regions.",
    challenges: ["Seasonal allergies and dust", "Dry skin and eyes", "Changing temperatures causing discomfort", "Festival-season food excess"],
    foods: ["Seasonal fruits such as guava, papaya and citrus.", "Millets, whole grains, pulses and nuts.", "Cooked vegetables and moderate portions of festival sweets.", "Adequate protein at each main meal."],
    hydration: "Continue regular water intake even when thirst reduces with cooler weather. Warm water, soups and buttermilk can be pleasant.",
    activity: "Cooler mornings and evenings are good for walking, yoga and outdoor activity. Maintain strength work twice a week.",
    sleep: "Keep a consistent bedtime as nights lengthen. Aerate bedding and reduce dust in the bedroom if allergies are an issue.",
    hygiene: ["Wash hands during festival gatherings.", "Keep dust-sensitive areas clean.", "Avoid sharing utensils when unwell."],
    precautions: ["Do not ignore persistent wheeze or breathlessness.", "Limit very oily and sugary foods if they crowd out balanced meals.", "Check air quality before outdoor exercise where applicable."],
    traditional: "Sharad ritucharya traditionally recommends foods that are light, cool and mildly sweet, with attention to not overeating during festivals. The emphasis on moderation remains practical.",
    modern: "Autumn guidance focuses on allergy triggers, air quality, vaccination and maintaining balanced eating during celebrations.",
    references: [REFERENCES.aaaai, REFERENCES.icmrNin, REFERENCES.ayush]
  },
  {
    season: "winter",
    title: { en: "Winter (Hemant / Shishir)", hi: "\u0936\u0940\u0924 \u090B\u0924\u0941", kn: "\u0C9A\u0CB3\u0CBF\u0C97\u0CBE\u0CB2" },
    months: "Roughly November\u2013February, colder in northern India",
    summary: {
      en: "Appetite often increases and activity can drop. Keep moving and choose warming, balanced meals.",
      hi: "\u092D\u0942\u0916 \u092C\u0922\u093C \u0938\u0915\u0924\u0940 \u0939\u0948 \u0914\u0930 \u0917\u0924\u093F\u0935\u093F\u0927\u093F \u0915\u092E \u0939\u094B \u0938\u0915\u0924\u0940 \u0939\u0948\u0964 \u0938\u0915\u094D\u0930\u093F\u092F \u0930\u0939\u0947\u0902 \u0914\u0930 \u0917\u0930\u094D\u092E, \u0938\u0902\u0924\u0941\u0932\u093F\u0924 \u092D\u094B\u091C\u0928 \u091A\u0941\u0928\u0947\u0902\u0964",
      kn: "\u0CB9\u0CB8\u0CBF\u0CB5\u0CC1 \u0CB9\u0CC6\u0C9A\u0CCD\u0C9A\u0CBE\u0C97\u0CAC\u0CB9\u0CC1\u0CA6\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C9A\u0C9F\u0CC1\u0CB5\u0C9F\u0CBF\u0C95\u0CC6 \u0C95\u0CA1\u0CBF\u0CAE\u0CC6\u0CAF\u0CBE\u0C97\u0CAC\u0CB9\u0CC1\u0CA6\u0CC1. \u0C9A\u0CB2\u0CA8\u0CB6\u0CC0\u0CB2\u0CB0\u0CBE\u0C97\u0CBF\u0CB0\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAC\u0CC6\u0C9A\u0CCD\u0C9A\u0C97\u0CBF\u0CA8 \u0CB8\u0CAE\u0CA4\u0CCB\u0CB2\u0CBF\u0CA4 \u0C86\u0CB9\u0CBE\u0CB0 \u0C86\u0CB0\u0CBF\u0CB8\u0CBF."
    },
    characteristics: "Cold temperatures, dry air in many regions, shorter daylight and more time indoors.",
    challenges: ["Reduced physical activity", "Dry skin and lips", "Respiratory infections", "Overeating rich foods", "Poor indoor air from heating or smoke"],
    foods: ["Warm soups, dal, khichdi and cooked vegetables.", "Seasonal greens such as spinach, methi and mustard greens.", "Nuts, seeds and moderate amounts of ghee or oil.", "Whole grains such as bajra, ragi, wheat and rice.", "Seasonal fruits such as oranges, guava and apples."],
    hydration: "Warm water, soups and herbal drinks can support fluid intake. Keep drinking regularly even if thirst is lower.",
    activity: "Warm up well before outdoor exercise. Layer clothing and choose daylight hours. Indoor activity is a good backup.",
    sleep: "Keep the bed warm without overheating the room. Ventilate safely when using any heating or cooking fuel; never use a coal fire or generator indoors.",
    hygiene: ["Wash hands often during cold and flu season.", "Cover coughs and sneezes.", "Ventilate rooms while avoiding cold draughts.", "Moisturise dry skin if needed."],
    precautions: ["Do not use indoor smoke or unvented fuel for heating.", "People with asthma or heart disease should follow their care plan in cold weather.", "Avoid excessive alcohol as a way to stay warm."],
    traditional: "Hemant ritucharya traditionally allows richer, warming foods and describes increased digestive strength in winter. Moderation and individual digestion remain important; the text does not justify unrestricted eating.",
    modern: "Winter health guidance emphasises hand hygiene, vaccination where recommended, safe indoor air, skin care and maintaining activity.",
    references: [REFERENCES.whoIpc, REFERENCES.mohfw, REFERENCES.icmrNin, REFERENCES.ayush]
  },
  {
    season: "spring",
    title: { en: "Spring (Vasant)", hi: "\u0935\u0938\u0902\u0924 \u090B\u0924\u0941", kn: "\u0CB5\u0CB8\u0C82\u0CA4 \u0C8B\u0CA4\u0CC1" },
    months: "Roughly February\u2013April",
    summary: {
      en: "Warmer days and seasonal blooms can bring allergies. Lighten heavy habits gradually.",
      hi: "\u0917\u0930\u094D\u092E \u0926\u093F\u0928 \u0914\u0930 \u092E\u094C\u0938\u092E\u0940 \u092B\u0942\u0932 \u090F\u0932\u0930\u094D\u091C\u0940 \u0932\u093E \u0938\u0915\u0924\u0947 \u0939\u0948\u0902\u0964 \u092D\u093E\u0930\u0940 \u0906\u0926\u0924\u094B\u0902 \u0915\u094B \u0927\u0940\u0930\u0947-\u0927\u0940\u0930\u0947 \u0939\u0932\u094D\u0915\u093E \u0915\u0930\u0947\u0902\u0964",
      kn: "\u0CAC\u0CC6\u0C9A\u0CCD\u0C9A\u0C97\u0CBF\u0CA8 \u0CA6\u0CBF\u0CA8\u0C97\u0CB3\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C95\u0CBE\u0CB2\u0CCB\u0C9A\u0CBF\u0CA4 \u0CB9\u0CC2\u0CB5\u0CC1\u0C97\u0CB3\u0CC1 \u0C85\u0CB2\u0CB0\u0CCD\u0C9C\u0CBF \u0CA4\u0CB0\u0CAC\u0CB9\u0CC1\u0CA6\u0CC1. \u0CAD\u0CBE\u0CB0\u0CB5\u0CBE\u0CA6 \u0C85\u0CAD\u0CCD\u0CAF\u0CBE\u0CB8\u0C97\u0CB3\u0CA8\u0CCD\u0CA8\u0CC1 \u0CA8\u0CBF\u0CA7\u0CBE\u0CA8\u0CB5\u0CBE\u0C97\u0CBF \u0CB9\u0C97\u0CC1\u0CB0\u0C97\u0CCA\u0CB3\u0CBF\u0CB8\u0CBF."
    },
    characteristics: "Moderate temperatures, flowering trees and increasing daylight. Weather can change quickly.",
    challenges: ["Seasonal allergic rhinitis", "Dust and pollen exposure", "Variable temperatures", "Festival sweets and fried foods"],
    foods: ["Fresh seasonal vegetables and fruit.", "Light dal, rice, roti and salads.", "Roasted grains and nuts as snacks.", "Limit very heavy fried foods to occasional portions."],
    hydration: "Return to regular water intake as temperatures rise. Carry water during outdoor activity.",
    activity: "Use pleasant weather for walks and outdoor activity, checking local air quality and pollen if you have allergies.",
    sleep: "Longer daylight can shift bedtime later; keep a consistent schedule. Wash bedding to reduce pollen and dust.",
    hygiene: ["Shower after long outdoor exposure if pollen bothers you.", "Wash hands and keep food covered at outdoor gatherings.", "Clean fans and filters before summer."],
    precautions: ["Do not self-diagnose asthma or start medicines for breathlessness.", "If allergies are severe, consult a clinician about appropriate treatment.", "Avoid outdoor exercise during poor air-quality episodes."],
    traditional: "Vasant ritucharya traditionally recommends gradual reduction of heavy winter foods and attention to kapha-related sluggishness. This is a traditional framework, not a disease treatment.",
    modern: "Spring guidance focuses on allergy management, air quality, safe outdoor activity and continued balanced eating.",
    references: [REFERENCES.aaaai, REFERENCES.whoActivity, REFERENCES.ayush]
  }
];
var SEASONAL_AWARENESS = [
  {
    id: "heat-illness",
    title: { en: "Heat-related illness awareness", hi: "\u0917\u0930\u094D\u092E\u0940 \u0938\u0947 \u0939\u094B\u0928\u0947 \u0935\u093E\u0932\u0940 \u092C\u0940\u092E\u093E\u0930\u0940", kn: "\u0CAC\u0CBF\u0CB8\u0CBF\u0CB2\u0CBF\u0CA8\u0CBF\u0C82\u0CA6 \u0C89\u0C82\u0C9F\u0CBE\u0C97\u0CC1\u0CB5 \u0C85\u0CA8\u0CBE\u0CB0\u0CCB\u0C97\u0CCD\u0CAF" },
    summary: {
      en: "Know the early signs of heat stress and how to cool down safely.",
      hi: "\u0917\u0930\u094D\u092E\u0940 \u0938\u0947 \u0925\u0915\u093E\u0928 \u0915\u0947 \u0936\u0941\u0930\u0941\u0906\u0924\u0940 \u0938\u0902\u0915\u0947\u0924 \u0914\u0930 \u0938\u0941\u0930\u0915\u094D\u0937\u093F\u0924 \u0930\u0942\u092A \u0938\u0947 \u0920\u0902\u0921\u093E \u0939\u094B\u0928\u0947 \u0915\u093E \u0924\u0930\u0940\u0915\u093E \u091C\u093E\u0928\u0947\u0902\u0964",
      kn: "\u0CAC\u0CBF\u0CB8\u0CBF\u0CB2\u0CBF\u0CA8 \u0C86\u0CAF\u0CBE\u0CB8\u0CA6 \u0C86\u0CB0\u0C82\u0CAD\u0CBF\u0C95 \u0CB2\u0C95\u0CCD\u0CB7\u0CA3\u0C97\u0CB3\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB8\u0CC1\u0CB0\u0C95\u0CCD\u0CB7\u0CBF\u0CA4 \u0CA4\u0C82\u0CAA\u0CBE\u0C97\u0CBF\u0CB8\u0CC1\u0CB5 \u0CB5\u0CBF\u0CA7\u0CBE\u0CA8 \u0CA4\u0CBF\u0CB3\u0CBF\u0CAF\u0CBF\u0CB0\u0CBF."
    },
    explanation: "In hot weather the body can struggle to regulate temperature, especially during physical work or when fluid is insufficient. Heat exhaustion and heat stroke are medical emergencies in severe cases.",
    signs: ["Heavy sweating, weakness, dizziness", "Headache, nausea or muscle cramps", "Fast heartbeat", "In severe cases: confusion, fainting, hot skin or very high body temperature"],
    prevention: ["Drink water regularly; do not wait until very thirsty.", "Avoid strenuous outdoor work in peak heat.", "Rest in shade and wear light clothing.", "Check on older adults, children and people who live alone."],
    hygiene: ["Bathe to cool down and keep skin clean.", "Keep drinking water covered and safe."],
    seekCare: ["Confusion, fainting or collapse", "Hot dry skin with very high body temperature", "No improvement after moving to a cool place and drinking fluids", "Chest pain or severe breathlessness"],
    references: [REFERENCES.whoHeat, REFERENCES.mohfw]
  },
  {
    id: "dehydration",
    title: { en: "Dehydration awareness", hi: "\u0928\u093F\u0930\u094D\u091C\u0932\u0940\u0915\u0930\u0923 \u0915\u0940 \u091C\u093E\u0928\u0915\u093E\u0930\u0940", kn: "\u0CA8\u0CBF\u0CB0\u0CCD\u0C9C\u0CB2\u0CC0\u0C95\u0CB0\u0CA3 \u0C9C\u0CBE\u0C97\u0CC3\u0CA4\u0CBF" },
    summary: {
      en: "Early dehydration is easy to miss. Dark urine and thirst are useful everyday clues.",
      hi: "\u0939\u0932\u094D\u0915\u093E \u0928\u093F\u0930\u094D\u091C\u0932\u0940\u0915\u0930\u0923 \u0906\u0938\u093E\u0928\u0940 \u0938\u0947 \u091B\u0942\u091F \u0938\u0915\u0924\u093E \u0939\u0948\u0964 \u0917\u0939\u0930\u093E \u092E\u0942\u0924\u094D\u0930 \u0914\u0930 \u092A\u094D\u092F\u093E\u0938 \u0930\u094B\u091C\u093C\u092E\u0930\u094D\u0930\u093E \u0915\u0947 \u0938\u0902\u0915\u0947\u0924 \u0939\u0948\u0902\u0964",
      kn: "\u0CB8\u0CCC\u0CAE\u0CCD\u0CAF \u0CA8\u0CBF\u0CB0\u0CCD\u0C9C\u0CB2\u0CC0\u0C95\u0CB0\u0CA3 \u0CB8\u0CC1\u0CB2\u0CAD\u0CB5\u0CBE\u0C97\u0CBF \u0C97\u0CAE\u0CA8\u0C95\u0CCD\u0C95\u0CC6 \u0CAC\u0CB0\u0CA6\u0CC6 \u0C87\u0CB0\u0CAC\u0CB9\u0CC1\u0CA6\u0CC1. \u0C97\u0CBE\u0CA2 \u0CAE\u0CC2\u0CA4\u0CCD\u0CB0 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CAC\u0CBE\u0CAF\u0CBE\u0CB0\u0CBF\u0C95\u0CC6 \u0CA6\u0CBF\u0CA8\u0CA8\u0CBF\u0CA4\u0CCD\u0CAF\u0CA6 \u0CB8\u0CC2\u0C9A\u0CA8\u0CC6\u0C97\u0CB3\u0CC1."
    },
    explanation: "Dehydration occurs when fluid loss exceeds intake. It can result from heat, exercise, fever, vomiting or diarrhoea. Infants and older adults are more vulnerable.",
    signs: ["Thirst, dry mouth, tiredness", "Dark yellow urine and less frequent urination", "Dizziness on standing", "In severe cases: confusion, rapid heartbeat, sunken eyes"],
    prevention: ["Carry and sip water through the day.", "Drink extra during heat, exercise, fever or travel.", "Include water-rich foods such as fruit and vegetables.", "Use oral rehydration solution when advised for diarrhoea."],
    hygiene: ["Use safe drinking water.", "Wash hands before preparing drinks and food.", "Clean water containers regularly."],
    seekCare: ["Very little urine for many hours", "Confusion, drowsiness or fainting", "Persistent vomiting or diarrhoea", "Dehydration in a young child or frail older adult"],
    references: [REFERENCES.whoWater, REFERENCES.whoFoodSafety]
  },
  {
    id: "mosquito",
    title: { en: "Mosquito-borne disease prevention", hi: "\u092E\u091A\u094D\u091B\u0930 \u091C\u0928\u093F\u0924 \u0930\u094B\u0917\u094B\u0902 \u0938\u0947 \u092C\u091A\u093E\u0935", kn: "\u0CB8\u0CCA\u0CB3\u0CCD\u0CB3\u0CC6 \u0C9C\u0CA8\u0CBF\u0CA4 \u0CB0\u0CCB\u0C97\u0C97\u0CB3 \u0CA4\u0CA1\u0CC6\u0C97\u0C9F\u0CCD\u0C9F\u0CC1\u0CB5\u0CBF\u0C95\u0CC6" },
    summary: {
      en: "Remove stagnant water and use mosquito protection, especially during and after the monsoon.",
      hi: "\u0920\u0939\u0930\u093E \u092A\u093E\u0928\u0940 \u0939\u091F\u093E\u090F\u0901 \u0914\u0930 \u092E\u091A\u094D\u091B\u0930\u094B\u0902 \u0938\u0947 \u092C\u091A\u093E\u0935 \u0915\u0930\u0947\u0902, \u0935\u093F\u0936\u0947\u0937\u0915\u0930 \u092E\u093E\u0928\u0938\u0942\u0928 \u092E\u0947\u0902 \u0914\u0930 \u0909\u0938\u0915\u0947 \u092C\u093E\u0926\u0964",
      kn: "\u0CA8\u0CBF\u0C82\u0CA4 \u0CA8\u0CC0\u0CB0\u0CA8\u0CCD\u0CA8\u0CC1 \u0CA4\u0CC6\u0C97\u0CC6\u0CA6\u0CC1\u0CB9\u0CBE\u0C95\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB8\u0CCA\u0CB3\u0CCD\u0CB3\u0CC6 \u0CB0\u0C95\u0CCD\u0CB7\u0CA3\u0CC6 \u0CAC\u0CB3\u0CB8\u0CBF, \u0CAE\u0CC1\u0C96\u0CCD\u0CAF\u0CB5\u0CBE\u0C97\u0CBF \u0CAE\u0CC1\u0C82\u0C97\u0CBE\u0CB0\u0CBF\u0CA8\u0CB2\u0CCD\u0CB2\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CA8\u0C82\u0CA4\u0CB0."
    },
    explanation: "Dengue, chikungunya, malaria and Japanese encephalitis are spread by mosquitoes in different parts of India. Prevention focuses on reducing breeding sites and avoiding bites. This platform does not diagnose these diseases.",
    signs: ["Fever with headache, body ache or rash", "Joint pain (seen in chikungunya)", "Nausea or vomiting", "Warning signs in dengue include severe abdominal pain, persistent vomiting, bleeding gums or drowsiness"],
    prevention: ["Empty and scrub water containers, coolers and plant trays weekly.", "Use nets, screens, repellents and full-sleeved clothing.", "Support community fogging and clean-up efforts.", "Protect pregnant women and young children from bites."],
    hygiene: ["Keep stored water covered.", "Do not let water collect in discarded tyres, pots or tarpaulins.", "Wash hands and keep food covered."],
    seekCare: ["Fever with severe abdominal pain or persistent vomiting", "Bleeding gums, nosebleeds or unusual bruising", "Drowsiness, restlessness or difficulty breathing", "Any fever in a very young infant or pregnant person"],
    references: [REFERENCES.whoDengue, REFERENCES.ncdc, REFERENCES.mohfw]
  },
  {
    id: "food-water",
    title: { en: "Food and water hygiene", hi: "\u092D\u094B\u091C\u0928 \u0914\u0930 \u092A\u093E\u0928\u0940 \u0915\u0940 \u0938\u094D\u0935\u091A\u094D\u091B\u0924\u093E", kn: "\u0C86\u0CB9\u0CBE\u0CB0 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CA8\u0CC0\u0CB0\u0CBF\u0CA8 \u0CB8\u0CCD\u0CB5\u0C9A\u0CCD\u0C9B\u0CA4\u0CC6" },
    summary: {
      en: "Safe water, clean hands and proper storage prevent many stomach infections.",
      hi: "\u0938\u0941\u0930\u0915\u094D\u0937\u093F\u0924 \u092A\u093E\u0928\u0940, \u0938\u093E\u092B \u0939\u093E\u0925 \u0914\u0930 \u0909\u091A\u093F\u0924 \u092D\u0902\u0921\u093E\u0930\u0923 \u092A\u0947\u091F \u0915\u0947 \u0915\u0908 \u0938\u0902\u0915\u094D\u0930\u092E\u0923\u094B\u0902 \u0938\u0947 \u092C\u091A\u093E\u0924\u0947 \u0939\u0948\u0902\u0964",
      kn: "\u0CB8\u0CC1\u0CB0\u0C95\u0CCD\u0CB7\u0CBF\u0CA4 \u0CA8\u0CC0\u0CB0\u0CC1, \u0CB8\u0CCD\u0CB5\u0C9A\u0CCD\u0C9B \u0C95\u0CC8\u0C97\u0CB3\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CB8\u0CB0\u0CBF\u0CAF\u0CBE\u0CA6 \u0CB8\u0C82\u0C97\u0CCD\u0CB0\u0CB9\u0CA3\u0CC6 \u0C85\u0CA8\u0CC7\u0C95 \u0C9C\u0CA0\u0CB0 \u0CB8\u0CCB\u0C82\u0C95\u0CC1\u0C97\u0CB3\u0CA8\u0CCD\u0CA8\u0CC1 \u0CA4\u0CA1\u0CC6\u0CAF\u0CC1\u0CA4\u0CCD\u0CA4\u0CB5\u0CC6."
    },
    explanation: "Contaminated food and water can cause diarrhoea, typhoid, hepatitis A and other infections. Most prevention measures are simple and well established.",
    signs: ["Loose stools, vomiting or stomach cramps", "Fever with digestive symptoms", "Signs of dehydration such as dark urine or dizziness", "Blood in stool or persistent high fever"],
    prevention: ["Drink boiled, filtered or bottled safe water when unsure.", "Cook food thoroughly and reheat leftovers well.", "Keep raw and cooked food separate.", "Refrigerate perishables promptly."],
    hygiene: ["Wash hands with soap before eating and after the toilet.", "Wash fruit and vegetables with safe water.", "Clean utensils and cutting boards.", "Keep food covered and protect it from flies."],
    seekCare: ["Blood in stool or persistent high fever", "Severe dehydration or inability to keep fluids down", "Diarrhoea lasting more than a few days", "Symptoms in a young child, older adult or pregnant person"],
    references: [REFERENCES.whoFoodSafety, REFERENCES.whoIpc, REFERENCES.ncdc]
  },
  {
    id: "respiratory",
    title: { en: "Respiratory infection prevention", hi: "\u0936\u094D\u0935\u0938\u0928 \u0938\u0902\u0915\u094D\u0930\u092E\u0923 \u0938\u0947 \u092C\u091A\u093E\u0935", kn: "\u0C89\u0CB8\u0CBF\u0CB0\u0CBE\u0C9F\u0CA6 \u0CB8\u0CCB\u0C82\u0C95\u0CC1 \u0CA4\u0CA1\u0CC6\u0C97\u0C9F\u0CCD\u0C9F\u0CC1\u0CB5\u0CBF\u0C95\u0CC6" },
    summary: {
      en: "Hand hygiene, ventilation and cough etiquette reduce the spread of common respiratory infections.",
      hi: "\u0939\u093E\u0925 \u0915\u0940 \u0938\u094D\u0935\u091A\u094D\u091B\u0924\u093E, \u0935\u0947\u0902\u091F\u093F\u0932\u0947\u0936\u0928 \u0914\u0930 \u0916\u093E\u0901\u0938\u0940 \u0915\u0940 \u0936\u093F\u0937\u094D\u091F\u0924\u093E \u0938\u093E\u092E\u093E\u0928\u094D\u092F \u0936\u094D\u0935\u0938\u0928 \u0938\u0902\u0915\u094D\u0930\u092E\u0923\u094B\u0902 \u0915\u093E \u092A\u094D\u0930\u0938\u093E\u0930 \u0915\u092E \u0915\u0930\u0924\u0947 \u0939\u0948\u0902\u0964",
      kn: "\u0C95\u0CC8 \u0CB8\u0CCD\u0CB5\u0C9A\u0CCD\u0C9B\u0CA4\u0CC6, \u0C97\u0CBE\u0CB3\u0CBF\u0CAF\u0CBE\u0CA1\u0CC1\u0CB5\u0CBF\u0C95\u0CC6 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C95\u0CC6\u0CAE\u0CCD\u0CAE\u0CBF\u0CA8 \u0CB6\u0CBF\u0CB7\u0CCD\u0C9F\u0CBE\u0C9A\u0CBE\u0CB0 \u0CB8\u0CBE\u0CAE\u0CBE\u0CA8\u0CCD\u0CAF \u0C89\u0CB8\u0CBF\u0CB0\u0CBE\u0C9F\u0CA6 \u0CB8\u0CCB\u0C82\u0C95\u0CC1\u0C97\u0CB3 \u0CB9\u0CB0\u0CA1\u0CC1\u0CB5\u0CBF\u0C95\u0CC6\u0CAF\u0CA8\u0CCD\u0CA8\u0CC1 \u0C95\u0CA1\u0CBF\u0CAE\u0CC6 \u0CAE\u0CBE\u0CA1\u0CC1\u0CA4\u0CCD\u0CA4\u0CB5\u0CC6."
    },
    explanation: "Influenza, COVID-19 and other respiratory viruses spread through droplets, aerosols and contaminated hands. Seasonal peaks are common, especially in cooler months.",
    signs: ["Cough, sore throat, runny nose", "Fever, body ache and fatigue", "Breathlessness or chest discomfort in more severe illness", "Loss of smell or taste in some infections"],
    prevention: ["Stay up to date with recommended vaccines.", "Ventilate indoor spaces and gather outdoors when possible.", "Keep distance from people who are unwell.", "Follow local public-health advice during outbreaks."],
    hygiene: ["Cover coughs and sneezes with a tissue or elbow.", "Wash hands often, especially after coughing or touching shared surfaces.", "Clean frequently touched surfaces.", "Wear a mask in crowded health settings if advised."],
    seekCare: ["Difficulty breathing or chest pain", "Confusion or severe weakness", "Fever lasting several days or worsening after initial improvement", "High-risk pregnancy, very young age or serious chronic illness with fever"],
    references: [REFERENCES.whoIpc, REFERENCES.mohfw, REFERENCES.ncdc]
  },
  {
    id: "allergies",
    title: { en: "Seasonal allergy awareness", hi: "\u092E\u094C\u0938\u092E\u0940 \u090F\u0932\u0930\u094D\u091C\u0940 \u0915\u0940 \u091C\u093E\u0928\u0915\u093E\u0930\u0940", kn: "\u0C95\u0CBE\u0CB2\u0CCB\u0C9A\u0CBF\u0CA4 \u0C85\u0CB2\u0CB0\u0CCD\u0C9C\u0CBF \u0C9C\u0CBE\u0C97\u0CC3\u0CA4\u0CBF" },
    summary: {
      en: "Pollen and dust can trigger sneezing and itchy eyes. Reduce exposure and seek advice for persistent symptoms.",
      hi: "\u092A\u0930\u093E\u0917 \u0914\u0930 \u0927\u0942\u0932 \u091B\u0940\u0902\u0915 \u0914\u0930 \u0906\u0901\u0916\u094B\u0902 \u092E\u0947\u0902 \u0916\u0941\u091C\u0932\u0940 \u0915\u093E \u0915\u093E\u0930\u0923 \u092C\u0928 \u0938\u0915\u0924\u0947 \u0939\u0948\u0902\u0964 \u0938\u0902\u092A\u0930\u094D\u0915 \u0915\u092E \u0915\u0930\u0947\u0902 \u0914\u0930 \u0932\u0917\u093E\u0924\u093E\u0930 \u0932\u0915\u094D\u0937\u0923\u094B\u0902 \u092A\u0930 \u0938\u0932\u093E\u0939 \u0932\u0947\u0902\u0964",
      kn: "\u0CAA\u0CB0\u0CBE\u0C97 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CA7\u0CC2\u0CB3\u0CC1 \u0CB8\u0CC0\u0CA8\u0CC1 \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0C95\u0CA3\u0CCD\u0CA3\u0CC1 \u0CA4\u0CC1\u0CB0\u0CBF\u0C95\u0CC6\u0C97\u0CC6 \u0C95\u0CBE\u0CB0\u0CA3\u0CB5\u0CBE\u0C97\u0CAC\u0CB9\u0CC1\u0CA6\u0CC1. \u0CB8\u0C82\u0CAA\u0CB0\u0CCD\u0C95 \u0C95\u0CA1\u0CBF\u0CAE\u0CC6 \u0CAE\u0CBE\u0CA1\u0CBF \u0CAE\u0CA4\u0CCD\u0CA4\u0CC1 \u0CA8\u0CBF\u0CB0\u0C82\u0CA4\u0CB0 \u0CB2\u0C95\u0CCD\u0CB7\u0CA3\u0C97\u0CB3\u0CBF\u0C97\u0CC6 \u0CB8\u0CB2\u0CB9\u0CC6 \u0CAA\u0CA1\u0CC6\u0CAF\u0CBF\u0CB0\u0CBF."
    },
    explanation: "Allergic rhinitis is an immune response to pollen, dust mites, mould or animal dander. It is not contagious. This platform does not diagnose allergies.",
    signs: ["Sneezing, runny or blocked nose", "Itchy, watery eyes", "Throat irritation or cough", "Worsening around dust, pollen or certain seasons"],
    prevention: ["Check local pollen and air-quality information.", "Keep windows closed during high pollen periods if sensitive.", "Wash bedding regularly and reduce dust.", "Shower after extended outdoor exposure."],
    hygiene: ["Clean filters and damp dust surfaces.", "Avoid hanging laundry outside during high pollen if it triggers symptoms.", "Keep pets out of the bedroom if dander is a trigger."],
    seekCare: ["Breathing difficulty, wheeze or chest tightness", "Symptoms that interfere with sleep or daily life", "Facial pain, fever or thick discharge suggesting sinus infection", "A severe reaction with swelling or widespread hives"],
    references: [REFERENCES.aaaai, REFERENCES.whoIpc]
  }
];
function seasonForDate(date) {
  const month = date.getMonth();
  if (month >= 2 && month <= 5) return "summer";
  if (month >= 6 && month <= 8) return "monsoon";
  if (month === 9 || month === 10) return "autumn";
  if (month === 11 || month === 0 || month === 1) return "winter";
  return "spring";
}

// src/routes/wellness.ts
var wellnessRouter = Router4();
function readLanguage2(value) {
  const parsed = languageSchema.safeParse(value);
  return parsed.success ? parsed.data : "en";
}
function localized(value, lang) {
  return value[lang] || value.en;
}
wellnessRouter.get("/dinacharya", (req, res) => {
  const lang = readLanguage2(req.query.lang);
  const items = DINACHARYA.map((practice) => ({
    ...practice,
    title: localized(practice.title, lang),
    summary: localized(practice.summary, lang)
  }));
  res.json({
    items,
    language: lang,
    note: lang === "en" ? "Traditional explanations and scientific perspectives are shown separately." : "Titles and summaries are translated. Detailed traditional explanations, steps and scientific notes are currently available in English.",
    disclaimer: "Dinacharya is traditional Indian wellness knowledge. Practices are optional, and not every traditional claim is scientifically established. This is not medical advice."
  });
});
wellnessRouter.get("/practices", (req, res) => {
  const lang = readLanguage2(req.query.lang);
  const categories = PRACTICE_CATEGORIES.map((category) => ({
    ...category,
    title: localized(category.title, lang),
    description: localized(category.description, lang)
  }));
  const practices = SUSTAINABLE_PRACTICES.map((practice) => ({
    ...practice,
    title: localized(practice.title, lang),
    summary: localized(practice.summary, lang)
  }));
  res.json({
    categories,
    practices,
    language: lang,
    note: lang === "en" ? "These are optional, practical habits. Pick one or two to start rather than changing everything at once." : "Titles and summaries are translated. Detailed guidance remains in English for now."
  });
});
wellnessRouter.get("/ritucharya", (req, res) => {
  const lang = readLanguage2(req.query.lang);
  const season = typeof req.query.season === "string" ? req.query.season : null;
  const filtered = season ? RITUCHARYA.filter((entry) => entry.season === season) : RITUCHARYA;
  const items = filtered.map((entry) => ({
    ...entry,
    title: localized(entry.title, lang),
    summary: localized(entry.summary, lang)
  }));
  const currentSeason = seasonForDate(/* @__PURE__ */ new Date());
  res.json({
    seasons: items,
    currentSeason,
    language: lang,
    note: lang === "en" ? "The traditional perspective and modern public-health guidance are presented separately." : "\u0936\u0940\u0930\u094D\u0937\u0915 \u0914\u0930 \u0938\u093E\u0930\u093E\u0902\u0936 \u0905\u0928\u0941\u0935\u093E\u0926\u093F\u0924 \u0939\u0948\u0902\u0964 \u0935\u093F\u0938\u094D\u0924\u0943\u0924 \u092A\u093E\u0930\u0902\u092A\u0930\u093F\u0915 \u0914\u0930 \u0935\u0948\u091C\u094D\u091E\u093E\u0928\u093F\u0915 \u0935\u094D\u092F\u093E\u0916\u094D\u092F\u093E \u092B\u093F\u0932\u0939\u093E\u0932 \u0905\u0902\u0917\u094D\u0930\u0947\u091C\u093C\u0940 \u092E\u0947\u0902 \u0909\u092A\u0932\u092C\u094D\u0927 \u0939\u0948\u0964",
    disclaimer: "Seasonal guidance is educational. It does not prevent, diagnose or cure disease. Follow local public-health advice and consult a professional for health concerns."
  });
});
wellnessRouter.get("/seasonal", (req, res) => {
  const lang = readLanguage2(req.query.lang);
  const topics = SEASONAL_AWARENESS.map((topic) => ({
    ...topic,
    title: localized(topic.title, lang),
    summary: localized(topic.summary, lang)
  }));
  res.json({
    topics,
    language: lang,
    note: lang === "en" ? "Awareness content is based on public-health organisations. It is not a symptom checker." : "\u0936\u0940\u0930\u094D\u0937\u0915 \u0914\u0930 \u0938\u093E\u0930\u093E\u0902\u0936 \u0905\u0928\u0941\u0935\u093E\u0926\u093F\u0924 \u0939\u0948\u0902\u0964 \u0935\u093F\u0938\u094D\u0924\u0943\u0924 \u091C\u093E\u0928\u0915\u093E\u0930\u0940 \u092B\u093F\u0932\u0939\u093E\u0932 \u0905\u0902\u0917\u094D\u0930\u0947\u091C\u093C\u0940 \u092E\u0947\u0902 \u0909\u092A\u0932\u092C\u094D\u0927 \u0939\u0948\u0964",
    disclaimer: "This information is educational and cannot diagnose illness. Do not use it to decide whether to delay medical care. When in doubt, seek professional advice."
  });
});

// src/routes/push.ts
import { Router as Router5 } from "express";
import { z as z3 } from "zod";

// src/services/pushStore.ts
import fs3 from "fs";
import path3 from "path";
var MAX_RECORDS = 500;
function storePath() {
  const configured2 = env.pushStorePath;
  return path3.isAbsolute(configured2) ? configured2 : path3.resolve(process.cwd(), configured2);
}
var PushStore = class {
  records = [];
  loaded = false;
  writeQueued = false;
  load() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const file = storePath();
      if (!fs3.existsSync(file)) return;
      const parsed = JSON.parse(fs3.readFileSync(file, "utf8"));
      if (Array.isArray(parsed.records)) {
        this.records = parsed.records.filter(
          (record) => record && typeof record.subscription?.endpoint === "string" && typeof record.uid === "string"
        );
      }
    } catch (error) {
      logger.warn("Could not read push store; starting with an empty store");
    }
  }
  save() {
    if (this.writeQueued) return;
    this.writeQueued = true;
    queueMicrotask(() => {
      this.writeQueued = false;
      try {
        const file = storePath();
        fs3.mkdirSync(path3.dirname(file), { recursive: true });
        fs3.writeFileSync(file, JSON.stringify({ records: this.records }, null, 2), { mode: 384 });
      } catch (error) {
        logger.error("Failed to persist push store", error);
      }
    });
  }
  upsert(record) {
    this.load();
    const existing = this.records.find((entry) => entry.subscription.endpoint === record.subscription.endpoint);
    if (existing) {
      existing.uid = record.uid;
      existing.subscription = record.subscription;
      existing.timezone = record.timezone;
      existing.enabled = record.enabled;
      existing.reminders = record.reminders;
      existing.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    } else {
      this.records.push({ ...record, updatedAt: (/* @__PURE__ */ new Date()).toISOString(), lastSent: record.lastSent ?? {} });
    }
    if (this.records.length > MAX_RECORDS) this.records = this.records.slice(-MAX_RECORDS);
    this.save();
  }
  removeByEndpoint(endpoint) {
    this.load();
    const before = this.records.length;
    this.records = this.records.filter((entry) => entry.subscription.endpoint !== endpoint);
    if (this.records.length !== before) this.save();
  }
  removeByUid(uid) {
    this.load();
    const before = this.records.length;
    this.records = this.records.filter((entry) => entry.uid !== uid);
    if (this.records.length !== before) this.save();
  }
  removeByEndpointAndUid(endpoint, uid) {
    this.load();
    const before = this.records.length;
    this.records = this.records.filter((entry) => !(entry.subscription.endpoint === endpoint && entry.uid === uid));
    if (this.records.length !== before) this.save();
  }
  all() {
    this.load();
    return this.records;
  }
  find(endpoint, uid) {
    this.load();
    return this.records.find((entry) => entry.subscription.endpoint === endpoint && entry.uid === uid);
  }
  markSent(endpoint, key, at) {
    this.load();
    const record = this.records.find((entry) => entry.subscription.endpoint === endpoint);
    if (!record) return;
    record.lastSent[key] = at;
    const cutoff = Date.now() - 3 * 24 * 60 * 60 * 1e3;
    for (const [existingKey, timestamp] of Object.entries(record.lastSent)) {
      if (new Date(timestamp).getTime() < cutoff) delete record.lastSent[existingKey];
    }
    this.save();
  }
  setEnabled(endpoint, uid, enabled) {
    this.load();
    const record = this.records.find((entry) => entry.subscription.endpoint === endpoint && entry.uid === uid);
    if (record) {
      record.enabled = enabled;
      record.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      this.save();
    }
  }
};
var pushStore = new PushStore();

// src/services/pushScheduler.ts
import { sendNotification, setVapidDetails } from "web-push";
import cron from "node-cron";
var configured = false;
function isWebPushEnabled() {
  return Boolean(env.vapidPublicKey && env.vapidPrivateKey);
}
function getVapidPublicKey() {
  return isWebPushEnabled() ? env.vapidPublicKey : null;
}
function configure() {
  if (configured || !isWebPushEnabled()) return false;
  setVapidDetails(env.vapidSubject, env.vapidPublicKey, env.vapidPrivateKey);
  configured = true;
  return true;
}
function getLocalTime(timezone, now = /* @__PURE__ */ new Date()) {
  try {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hourCycle: "h23"
    });
    const parts = Object.fromEntries(formatter.formatToParts(now).map((part) => [part.type, part.value]));
    const weekdays = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6
    };
    const weekday = weekdays[parts.weekday ?? ""];
    if (weekday == null || !parts.year || !parts.month || !parts.day) return null;
    return {
      date: `${parts.year}-${parts.month}-${parts.day}`,
      time: `${parts.hour ?? "00"}:${parts.minute ?? "00"}`,
      weekday
    };
  } catch {
    return null;
  }
}
function isValidTimezone(timezone) {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: timezone }).format();
    return true;
  } catch {
    return false;
  }
}
async function send(record, payload) {
  if (!configure()) return false;
  try {
    await sendNotification(
      { endpoint: record.subscription.endpoint, keys: record.subscription.keys },
      JSON.stringify(payload),
      { TTL: 3600 }
    );
    return true;
  } catch (error) {
    const status = error.statusCode;
    if (status === 404 || status === 410) {
      logger.info("Removing expired push subscription");
      pushStore.removeByEndpoint(record.subscription.endpoint);
    } else {
      logger.warn(`Web push delivery failed${status ? ` (status ${status})` : ""}`);
    }
    return false;
  }
}
async function sendTestNotification(endpoint, uid) {
  const record = pushStore.find(endpoint, uid);
  if (!record) return false;
  return send(record, {
    title: "Svasthya test notification",
    body: "Notifications are working. Reminders will arrive at your scheduled local time.",
    url: "/reminders",
    tag: "svasthya-test"
  });
}
function startReminderScheduler() {
  if (!isWebPushEnabled()) {
    logger.warn("Web Push is not configured. Background reminders are disabled; in-page reminders will still work while the site is open.");
    return;
  }
  configure();
  let running = false;
  cron.schedule("* * * * *", async () => {
    if (running) return;
    running = true;
    const now = /* @__PURE__ */ new Date();
    try {
      for (const record of pushStore.all()) {
        if (!record.enabled || record.reminders.length === 0) continue;
        const local = getLocalTime(record.timezone, now);
        if (!local) continue;
        for (const reminder of record.reminders) {
          if (reminder.time !== local.time) continue;
          if (reminder.days && !reminder.days.includes(local.weekday)) continue;
          if (reminder.startDate && local.date < reminder.startDate) continue;
          if (reminder.endDate && local.date > reminder.endDate) continue;
          const dedupeKey = `${reminder.id}:${local.date}:${reminder.time}`;
          if (record.lastSent[dedupeKey]) continue;
          const delivered = await send(record, {
            title: reminder.title,
            body: reminder.body || "A gentle reminder from Svasthya.",
            url: "/reminders",
            tag: `reminder-${reminder.id}-${local.date}`
          });
          if (delivered) pushStore.markSent(record.subscription.endpoint, dedupeKey, now.toISOString());
        }
      }
    } catch (error) {
      logger.error("Reminder scheduler error", error);
    } finally {
      running = false;
    }
  });
  logger.info("Reminder scheduler started (checks every minute)");
}

// src/routes/push.ts
var pushRouter = Router5();
var endpointSchema = z3.object({ endpoint: z3.string().url().max(1e3) });
pushRouter.get("/config", (_req, res) => {
  res.json({
    enabled: isWebPushEnabled(),
    publicKey: getVapidPublicKey(),
    note: isWebPushEnabled() ? "Web Push is configured. Background reminders can be delivered while the site is closed." : "Web Push is not configured on this server. Reminders still work while the Svasthya tab is open."
  });
});
pushRouter.post("/sync", requireAuth, validateBody(pushSyncSchema), (req, res) => {
  const { subscription, timezone, enabled, reminders } = req.body;
  if (!isValidTimezone(timezone)) {
    throw new ApiError(400, "INVALID_TIMEZONE", "The browser reported an unknown timezone.");
  }
  const uid = req.authUser.uid;
  const existing = pushStore.find(subscription.endpoint, uid);
  pushStore.upsert({
    uid,
    subscription,
    timezone,
    enabled,
    reminders,
    lastSent: existing?.lastSent ?? {}
  });
  res.json({
    synced: true,
    reminderCount: reminders.length,
    backgroundDelivery: isWebPushEnabled()
  });
});
pushRouter.post("/unsubscribe", requireAuth, validateBody(endpointSchema), (req, res) => {
  pushStore.removeByEndpointAndUid(req.body.endpoint, req.authUser.uid);
  res.json({ removed: true });
});
pushRouter.post("/test", requireAuth, validateBody(endpointSchema), async (req, res) => {
  if (!isWebPushEnabled()) {
    throw new ApiError(503, "PUSH_NOT_CONFIGURED", "Web Push is not configured on the server, so a test push cannot be sent. In-page notifications still work while this tab is open.");
  }
  const record = pushStore.find(req.body.endpoint, req.authUser.uid);
  if (!record) {
    throw new ApiError(404, "SUBSCRIPTION_NOT_FOUND", "Sync this browser for notifications first.");
  }
  const sent = await sendTestNotification(req.body.endpoint, req.authUser.uid);
  if (!sent) throw new ApiError(502, "PUSH_FAILED", "The test notification could not be delivered. The subscription may have expired.");
  res.json({ sent: true });
});

// src/routes/system.ts
import { Router as Router6 } from "express";
var systemRouter = Router6();
systemRouter.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    time: (/* @__PURE__ */ new Date()).toISOString(),
    capabilities: {
      ai: capabilities.ai,
      firebaseAdmin: capabilities.firebaseAdmin,
      webPush: capabilities.webPush,
      usda: capabilities.usda
    }
  });
});
systemRouter.get("/config", (_req, res) => {
  res.json({
    app: "Svasthya",
    version: "1.0.0",
    languages: ["en", "hi", "kn"],
    capabilities: {
      ai: capabilities.ai,
      firebaseAdmin: capabilities.firebaseAdmin,
      firebaseClient: capabilities.firebaseClient,
      webPush: capabilities.webPush,
      usda: capabilities.usda
    },
    foodDatabaseSize: FOODS.length,
    limitations: [
      "Food-image analysis estimates what is visible and cannot determine exact weight, oil or hidden ingredients.",
      "Nutrition is calculated from a curated database, not measured from your plate.",
      "Browser sensors and activity inference are estimates and vary by device.",
      "This platform is educational and does not diagnose or treat disease."
    ],
    disclaimer: "Svasthya provides general wellness education. It is not a substitute for professional medical advice, diagnosis or treatment."
  });
});

// src/routes/account.ts
import { Router as Router7 } from "express";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth as getAuth2 } from "firebase-admin/auth";
var accountRouter = Router7();
var USER_COLLECTIONS = [
  "mealRecords",
  "mealPlans",
  "activityRecords",
  "hydrationRecords",
  "sleepRecords",
  "reminders",
  "reminderHistory",
  "dailyPractices",
  "chatHistory"
];
accountRouter.post("/delete", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (user.isGuest) {
    throw new ApiError(400, "GUEST_ACCOUNT", "Guest data is stored only in this browser. Use the Profile page to clear it locally.");
  }
  const admin = getFirebaseAdmin();
  if (!admin) {
    throw new ApiError(
      503,
      "FIREBASE_ADMIN_NOT_CONFIGURED",
      "Account deletion requires Firebase Admin credentials on the server. You can still delete locally cached data, but the Firebase account must be removed in the Firebase Console."
    );
  }
  const db = getFirestore(admin);
  for (const collectionName of USER_COLLECTIONS) {
    for (; ; ) {
      const snapshot = await db.collection(collectionName).where("userId", "==", user.uid).limit(400).get();
      if (snapshot.empty) break;
      const batch = db.batch();
      snapshot.docs.forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
    }
  }
  try {
    await db.doc(`users/${user.uid}`).delete();
  } catch (error) {
    logger.warn("Could not delete profile document (it may not exist)");
  }
  pushStore.removeByUid(user.uid);
  await getAuth2(admin).deleteUser(user.uid);
  res.json({ deleted: true });
});

// src/app.ts
var app2 = express();
app2.disable("x-powered-by");
app2.set("trust proxy", 1);
app2.use(
  helmet({
    contentSecurityPolicy: env.isProduction ? {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "https:"],
        connectSrc: ["'self'", "https:"],
        fontSrc: ["'self'", "data:"],
        workerSrc: ["'self'", "blob:"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"]
      }
    } : false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" }
  })
);
var allowedOrigins = /* @__PURE__ */ new Set([
  env.clientOrigin,
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://localhost:5174"
]);
app2.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (!env.isProduction || allowedOrigins.has(origin)) return callback(null, true);
      return callback(new ApiError(403, "ORIGIN_NOT_ALLOWED", "This origin is not allowed. Set CLIENT_ORIGIN to your deployed website URL."));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-guest-id"],
    maxAge: 600
  })
);
app2.use(express.json({ limit: "1mb" }));
app2.use(express.urlencoded({ extended: false, limit: "1mb" }));
app2.use("/api", optionalAuth);
app2.use("/api", generalLimiter);
app2.use("/api", (req, res, next) => {
  const started = Date.now();
  res.on("finish", () => {
    logger.info("api_request", {
      method: req.method,
      path: req.path,
      status: res.statusCode,
      ms: Date.now() - started,
      guest: req.authUser?.isGuest ?? null,
      uid: req.authUser?.uid ? `${req.authUser.uid.slice(0, 6)}\u2026` : null
    });
  });
  next();
});
app2.use("/api/nutrition", nutritionRouter);
app2.use("/api/ingredients", ingredientsRouter);
app2.use("/api/diet", dietRouter);
app2.use("/api/assistant", assistantRouter);
app2.use("/api/wellness", wellnessRouter);
app2.use("/api/push", pushRouter);
app2.use("/api/account", accountRouter);
app2.use("/api", systemRouter);
app2.use("/api", notFound);
var candidates = [
  path4.resolve(process.cwd(), "../client/dist"),
  path4.resolve(process.cwd(), "client/dist")
];
var clientDist = candidates.find((candidate) => fs4.existsSync(path4.join(candidate, "index.html")));
if (clientDist) {
  app2.use(express.static(clientDist, { index: false, maxAge: "1h" }));
  app2.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api")) return next();
    return res.sendFile(path4.join(clientDist, "index.html"));
  });
} else {
  app2.get("/", (_req, res) => {
    res.json({
      name: "Svasthya API",
      status: "running",
      health: "/api/health",
      note: 'The React client runs separately with Vite during development. Run "npm run dev" from the project root.'
    });
  });
}
app2.use(errorHandler);

// src/server.ts
var server = app2.listen(env.port, () => {
  logger.info(`Svasthya API listening on http://localhost:${env.port}`, {
    environment: env.nodeEnv,
    ai: Boolean(env.geminiApiKey)
  });
  startReminderScheduler();
});
function shutdown(signal) {
  logger.info(`${signal} received, shutting down`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 1e4).unref();
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled promise rejection", reason);
});
