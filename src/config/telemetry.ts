/**
 * Whether this build reports crashes to Sentry and counts page views with
 * Vercel. Both accounts belong to the upstream author, so our own deployment
 * turns them off in `.env.production`.
 */
export const TELEMETRY_ENABLED = import.meta.env.VITE_TELEMETRY !== 'false'
