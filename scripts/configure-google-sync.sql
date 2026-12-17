-- Run once AFTER deploying both sync functions. This edits only their existing
-- pg_cron commands, preserving schedules, owners, enabled state and job IDs.
-- Supply the project's public legacy anon JWT as psql variable project_anon_jwt.
-- Never pass a service-role credential. No private token is stored in the job.
WITH target AS (
  SELECT jobid, jobname, replace(jobname, '-daily', '') AS source
  FROM cron.job
  WHERE jobname IN ('ga4-sync-daily', 'gsc-sync-daily')
    AND username = current_user
    AND command LIKE '%https://ftatmcyrmeyhghgckvbj.supabase.co/functions/v1/%'
), config AS (
  SELECT :'project_anon_jwt'::text AS jwt
), checked AS (
  SELECT jwt, convert_from(decode(
    translate(split_part(jwt, '.', 2), '-_', '+/') ||
    repeat('=', (4 - length(split_part(jwt, '.', 2)) % 4) % 4), 'base64'
  ), 'UTF8')::jsonb AS claims
  FROM config
)
SELECT jobname, cron.alter_job(job_id := jobid, command := format(
$job$
WITH challenge AS MATERIALIZED (
  SELECT encode(extensions.gen_random_bytes(32), 'hex') AS nonce
), pending AS (
  INSERT INTO public.clinic_settings(key, value, updated_at)
  SELECT 'internal_job:' || %1$L, jsonb_build_object('proof',
    encode(sha256(convert_to(%1$L || ':' || nonce, 'UTF8')), 'hex')), now()
  FROM challenge
  ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  RETURNING key
)
SELECT net.http_post(
  url := 'https://ftatmcyrmeyhghgckvbj.supabase.co/functions/v1/' || %1$L,
  headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer ' || %2$L,
    'x-google-sync-nonce', challenge.nonce
  ),
  body := '{}'::jsonb,
  timeout_milliseconds := 120000
)
FROM challenge CROSS JOIN pending;
$job$, source, jwt))
FROM target CROSS JOIN checked
WHERE claims->>'role' = 'anon' AND claims->>'ref' = 'ftatmcyrmeyhghgckvbj'
  AND (claims->>'exp')::bigint > extract(epoch FROM now())
  AND (SELECT count(*) FROM target) = 2;
