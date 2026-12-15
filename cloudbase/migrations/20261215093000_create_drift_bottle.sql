-- 「树洞信箱」公共漂流瓶集合。
-- 与 xiaow_cloud_profile / author_inbox 一致：仅由 xiaow-api 云函数以 service role
-- 访问（绕过 RLS），客户端无登录、无直连数据库权限。
-- 公开字段仅随机治愈昵称 + 心情文字 + 抱抱数 + 预设短句回响；device_uid
-- 只用于「我的瓶子」归属与撤回鉴权，永不随列表下发给其他客户端。

CREATE TABLE IF NOT EXISTS public.xiaow_drift_bottle (
  id text PRIMARY KEY,
  device_uid text NOT NULL,
  nickname text NOT NULL,
  content text NOT NULL,
  hugs integer NOT NULL DEFAULT 0,
  echoes jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS xiaow_drift_bottle_created_at_idx
  ON public.xiaow_drift_bottle (created_at DESC);

ALTER TABLE public.xiaow_drift_bottle ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xiaow_drift_bottle FORCE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.publish_drift_bottle(
  p_id text, p_device_uid text, p_nickname text, p_content text, p_created_at timestamptz
) RETURNS void
LANGUAGE plpgsql
AS $function$
BEGIN
  INSERT INTO xiaow_drift_bottle (id, device_uid, nickname, content, hugs, echoes, created_at)
  VALUES (p_id, p_device_uid, p_nickname, p_content, 0, '[]'::jsonb, p_created_at)
  ON CONFLICT (id) DO NOTHING;
END;
$function$;

CREATE OR REPLACE FUNCTION public.recall_drift_bottle(p_id text, p_device_uid text)
RETURNS void
LANGUAGE plpgsql
AS $function$
BEGIN
  DELETE FROM xiaow_drift_bottle WHERE id = p_id AND device_uid = p_device_uid;
END;
$function$;

-- 抱抱与预设短句回响：原子自增 + 数组追加，避免并发读改写丢计数。
CREATE OR REPLACE FUNCTION public.hug_drift_bottle(p_id text, p_phrase text)
RETURNS void
LANGUAGE plpgsql
AS $function$
BEGIN
  UPDATE xiaow_drift_bottle
     SET hugs = hugs + 1,
         echoes = CASE
           WHEN p_phrase IS NULL OR p_phrase = '' THEN echoes
           ELSE (echoes || jsonb_build_array(p_phrase))
         END
   WHERE id = p_id;
END;
$function$;
