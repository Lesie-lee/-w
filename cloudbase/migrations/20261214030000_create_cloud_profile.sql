-- P0-1 anonymous cloud data substrate.
-- One row per high-entropy anonymous device_uid; snapshot is a versioned JSON
-- envelope of mood entries / warm moments / session capsule.
-- Access only through the xiaow-api cloud function (service role bypasses RLS),
-- mirroring the existing public.author_inbox pattern.

CREATE TABLE IF NOT EXISTS public.xiaow_cloud_profile (
  device_uid text PRIMARY KEY,
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.xiaow_cloud_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xiaow_cloud_profile FORCE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.upsert_cloud_profile(
  p_device_uid text,
  p_snapshot jsonb
) RETURNS void
LANGUAGE plpgsql
AS $function$
BEGIN
  INSERT INTO xiaow_cloud_profile (device_uid, snapshot, created_at, updated_at)
  VALUES (p_device_uid, p_snapshot, now(), now())
  ON CONFLICT (device_uid) DO UPDATE
    SET snapshot = EXCLUDED.snapshot, updated_at = now();
END;
$function$;
