import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

/** Toutes les clés à renseigner sont expliquées dans README.md. Le déploiement échoue s'il en manque une. */
export const env = createEnv({
  server: {
    DATABASE_URL: z.string().url(),
    AUTH_SECRET: z.string().min(32, "AUTH_SECRET doit faire au moins 32 caractères"),
    ADMIN_USERNAME: z.string().min(1),
    /** Adresse qui reçoit le lien « mot de passe oublié » : celle du compte Resend. */
    OWNER_EMAIL: z.string().email(),
    RESEND_API_KEY: z.string().min(1),
    GROQ_API_KEY: z.string().min(1),
    R2_ENDPOINT: z.string().url(),
    R2_BUCKET_NAME: z.string().min(1),
    R2_ACCESS_KEY_ID: z.string().min(1),
    R2_SECRET_ACCESS_KEY: z.string().min(1),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  },
  client: {},
  runtimeEnv: {
    DATABASE_URL: process.env.DATABASE_URL,
    AUTH_SECRET: process.env.AUTH_SECRET,
    ADMIN_USERNAME: process.env.ADMIN_USERNAME,
    OWNER_EMAIL: process.env.OWNER_EMAIL,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    R2_ENDPOINT: process.env.R2_ENDPOINT,
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    NODE_ENV: process.env.NODE_ENV,
  },
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  emptyStringAsUndefined: true,
});
