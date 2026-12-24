-- 0055：工具人 AI 的全站用量上限顯示，與夜城社群介紹
-- 需要先執行過 0052、0053。可以重複執行
--
-- 1. 所有登入的人都看得到今天全站用了幾題、上限幾題，用完後工具人 AI 和寵物聊天都會停用
-- 2. AI 供應商（Groq）的免費額度先用完時，也會自動停用，等額度恢復再打開。這項要重新部署 assistant
-- 3. 加入夜城的社群介紹。只會加入一次，之後改過或刪掉的不會被蓋回來
-- 這個檔案是公開的，只放 KID 提供的介紹和已經公開的活動資訊

alter table public.ai_settings add column if not exists paused_until timestamptz;
alter table public.ai_settings add column if not exists community_added boolean not null default false;

/* ---------- 用量 ---------- */

-- 供應商回報額度用完時由 Edge Function 呼叫，最多停一天
create or replace function public.ai_pause(p_seconds integer)
returns void language sql security definer set search_path = '' as $$
  update public.ai_settings
  set paused_until = now() + make_interval(secs => least(greatest(coalesce(p_seconds, 0), 60), 86400))
  where id
$$;
revoke all on function public.ai_pause(integer) from public, anon, authenticated;
grant execute on function public.ai_pause(integer) to service_role;

-- 停用期間一律不收新問題，不管從哪個畫面問。寫在這裡就不用改 ai_begin()
create or replace function public.ai_check_pause()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_until timestamptz := (select s.paused_until from public.ai_settings s where s.id);
begin
  if v_until > now() then
    raise exception '免費 AI 額度用完了，% 後再來問我', to_char(v_until at time zone 'Asia/Taipei', 'MM/DD HH24:MI');
  end if;
  return new;
end $$;
revoke all on function public.ai_check_pause() from public, anon, authenticated;
drop trigger if exists ai_questions_pause on public.ai_questions;
create trigger ai_questions_pause before insert on public.ai_questions
  for each row execute function public.ai_check_pause();

-- 以 0052 為底：全站用量改為每個人都看得到，多了全站上限與停用時間
create or replace function public.ai_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(public.is_community(), false) then raise exception '沒有權限' using errcode = '42501'; end if;
  return (select jsonb_build_object(
    'enabled', s.enabled,
    'limit', case when public.is_admin() then null else s.user_daily end,
    'used', (select coalesce(sum(u.n), 0) from public.ai_usage u where u.day = public.ai_today() and u.user_id = auth.uid()),
    'total_used', (select coalesce(sum(u.n), 0) from public.ai_usage u where u.day = public.ai_today()),
    'total_limit', s.total_daily,
    'paused_until', case when s.paused_until > now() then s.paused_until end)
    from public.ai_settings s where s.id);
end $$;
revoke all on function public.ai_status() from public, anon;
grant execute on function public.ai_status() to authenticated;

/* ---------- 夜城社群介紹 ---------- */

do $seed$
begin
  if (select community_added from public.ai_settings where id) then return; end if;
  insert into public.ai_docs (title, audience, content) values
('夜城是什麼、由誰經營', 'community', '夜城的全名是「遊戲峽谷：開發冒險者的夜城」，是台灣的遊戲開發社群，主要在 Discord 上活動。
夜城由 KID、Kevin、香腸與貓貓四個人共同經營。問到創辦人、主理人或團隊成員時，就是這四位。
夜城的宗旨是提供獨立開發者一個溫暖的空間，大家一起交流聊天、一起成長、一起開發遊戲。
問到經營團隊的香腸時，指的是人，不是網站上的香腸寵物或夜城街道的香腸人。
夜城的 Discord 伺服器在 2021 年 6 月 29 日建立。
聯絡夜城：在 Discord 找管理員，或寄信到 nightcastle888@gmail.com。'),
('加入夜城可以做什麼', 'community', '喜歡遊戲或想做遊戲的人都歡迎加入夜城，從官網上的 Discord 連結就能進來。
分享作品：遊戲開發者可以宣傳自己的作品。
學習：有給新手的教學資源、開發者分享會、開發教學和主題讀書會，也有免費的開發資源。
交流：企劃、程式、美術、音效、測試等不同專長的人可以互相請教，也能做遊戲諮詢。
合作：可以找一起開發的夥伴，或尋找外包合作機會。
夜城在 YouTube、Instagram、Threads、巴哈姆特公會和 Facebook 也有帳號，連結都在官網。'),
('夜城辦過的活動', 'community', '夜城會辦 Game Jam、線上和實體講座、開發者分享會，也會參加遊戲展會。以下是辦過的活動，已經結束，不能再報名。想知道接下來的活動，請看官網的近期活動。
2025 年 5 月到 6 月：夜城接力 Game Jam #1，主題「上班族修羅場」，用 Unity 製作，七棒接力完成一款遊戲。
2026 年 2 月：夜城接力 Game Jam #2，主題「馬力歐眼中的世界」，用 Unreal 製作，十三棒接力完成一款遊戲。
2026 年 4 月 25 日：Vibe AI Unity 入門講座，在台北 digiBlock C 數位創新基地舉辦，免費參加。
2026 年 5 月 2 日：開發者分享會，由焊蛙遊戲分享怎麼從零開始做出卡牌遊戲。
2026 年 6 月 27 日：遊戲職場新鮮人 Q&A「十問遊戲人」，請業界開發者回答入行問題。
2026 年 7 月 5 日：《自拍蟲蟲》開發分享。
2026 年 10 月 25 日：在巴哈姆特 30 週年站聚擺攤，和 Godot 社群合辦「夜城 × Godot 的獨立遊戲同樂會」。
2026 年 12 月 18 日到 20 日：夜城 Game Jam #3 宜蘭包棟，19 位夥伴三天兩夜，分成 Unity 組和 Godot 組，用 AI 輔助做同一個題目。完成的作品是《拯救世界的按鈕》和《全世界都在經歷一場奇幻的冒險》。贊助單位是 Kiro 和 Tripo，協辦單位是 Yayapipi Studio。');
  update public.ai_settings set community_added = true where id;
end $seed$;
