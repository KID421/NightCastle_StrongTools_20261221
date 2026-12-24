-- 0053：工具人 AI 的預設資料
-- 需要先執行過 0052。可以重複執行：預設資料只會加入一次，之後改過或刪掉的不會被蓋回來
--
-- 1. 官網的名稱、標語、介紹、社群連結和自訂區塊（例如常見問題），AI 每次回答時直接讀最新的內容
-- 2. 加入平台使用說明，管理員可以在「工具人 AI」→「資料」修改、停用或刪除
-- 這個檔案是公開的，只放平台功能說明，不放夜城內部資訊

/* ---------- 官網內容 ---------- */

-- 只讀訪客本來就看得到的內容。沒執行 0048（官網編輯器）時略過自訂區塊
create or replace function public.ai_site_chunks()
returns table (seq integer, body text) language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_blocks jsonb;
begin
  return query
  select 0, concat_ws(E'\n',
    '名稱：' || nullif(btrim(s.site_title), ''),
    '標語：' || nullif(btrim(s.site_tagline), ''),
    '介紹：' || left(nullif(btrim(s.site_about), ''), 600),
    (select string_agg(case l.key when 'discord' then '加入夜城 Discord' when 'instagram' then 'Instagram'
        when 'facebook' then 'Facebook' when 'youtube' then 'YouTube' when 'website' then '網站'
        when 'email' then '聯絡 Email' else l.key end || '：' || l.value, E'\n' order by l.key)
      from jsonb_each_text(coalesce(s.site_links, '{}')) l where btrim(l.value) <> ''))
  from public.app_settings s limit 1;

  if to_regprocedure('public.public_site_layout()') is null then return; end if;
  execute 'select public.public_site_layout()' into v_blocks;
  return query
  select x.n::integer, left(x.t, 600) from (
    select b.n, btrim(concat_ws(E'\n', nullif(b.v ->> 'title', ''), nullif(b.v ->> 'body', ''),
      nullif(btrim(regexp_replace(regexp_replace(b.v ->> 'html', '</(p|li|h[1-6]|blockquote)>|<br ?/?>', E'\n', 'g'), '<[^>]+>', '', 'g')), ''),
      (select string_agg(concat_ws('：', nullif(i.v ->> 'title', ''), nullif(i.v ->> 'body', '')), E'\n' order by i.n)
        from jsonb_array_elements(case when jsonb_typeof(b.v -> 'items') = 'array' then b.v -> 'items' else '[]' end)
          with ordinality i(v, n)))) t
    from jsonb_array_elements(coalesce(v_blocks, '[]')) with ordinality b(v, n)
    where b.v ->> 'type' in ('text', 'split', 'cards', 'cta', 'faq') and b.v -> 'hidden' is distinct from 'true'::jsonb
  ) x where x.t <> '';
end $$;
revoke all on function public.ai_site_chunks() from public, anon, authenticated;

-- 以 0052 為底，多了官網內容
create or replace function public.ai_find(p_question text, p_previous text, p_audiences text[], p_budget integer)
returns table (title text, body text)
language sql stable security definer set search_path = '' as $$
  with c as materialized (
    select d.id, d.title, k.seq, k.body, lower(d.title) t, lower(k.body) b
    from public.ai_docs d join public.ai_chunks k on k.doc_id = d.id
    where d.enabled and d.audience = any (p_audiences)
    union all
    select '00000000-0000-0000-0000-000000000000', '夜城介紹與官網', s.seq, s.body, '夜城介紹與官網 夜城是什麼 加入夜城 聯絡', lower(s.body)
    from public.ai_site_chunks() s where s.body <> ''
  ),
  terms as (
    select w, max(weight) weight from (
      select unnest(public.ai_terms(p_question)) w, 1.0 weight
      union all
      select unnest(public.ai_terms(coalesce(p_previous, ''))), 0.35 -- 「那費用呢」這種追問要靠上一題
    ) x group by w
  ),
  hits as (
    select c.id, c.seq, terms.w, terms.weight,
      (strpos(c.b, terms.w) > 0)::integer + 2 * (strpos(c.t, terms.w) > 0)::integer s
    from c cross join terms
    where strpos(c.b, terms.w) > 0 or strpos(c.t, terms.w) > 0
  ),
  -- 越少段落提到的詞越重要
  idf as (select w, ln(1 + (select count(*) from c)::numeric / count(*)) v from hits group by w),
  scored as (
    select c.*, coalesce((select sum(h.s * h.weight * idf.v) from hits h join idf using (w) where h.id = c.id and h.seq = c.seq), 0) score
    from c
  ),
  ranked as (
    select s.*, sum(char_length(s.body)) over (order by s.score desc, s.id, s.seq) used,
      sum(char_length(s.body)) over () total
    from scored s
  )
  select r.title, r.body from ranked r
  where r.total <= p_budget or (r.score > 0 and r.used <= p_budget)
  order by r.score desc, r.id, r.seq
$$;

/* ---------- 預設資料 ---------- */

alter table public.ai_settings add column if not exists defaults_added boolean not null default false;

do $seed$
begin
  if (select defaults_added from public.ai_settings where id) then return; end if;
  insert into public.ai_docs (title, audience, content) values
('夜城平台可以做什麼', 'community', '夜城平台是夜城社群的網站，用 Discord 帳號登入。
沒登入也能看公開官網：社群介紹、近期活動、投票、問卷、作品和文章，也能報名活動。
一般成員登入後可以用：最新消息、工具人 AI、投票、問卷、作品牆、夜城街道、夜幣、個人頁面。
夥伴另外可以用內部工具：活動專案、待辦、行事曆、白板、記帳、器材借用、編輯紀錄。
左側選單的「所有功能」用縮圖列出你能用的每一個功能，點了就會打開。
電腦按 Ctrl + K（Mac 按 ⌘ K）可以搜尋。
每次更新了什麼，可以看左下角的「開發日誌」。'),
('登入與帳號開通', 'community', '怎麼登入：打開網站，按「使用 Discord 登入」，同意授權就完成了，不用另外註冊或設密碼。
第一次登入後如果看到「等待開通」，代表帳號已經建立，要等管理員開通。開通後按「重新檢查」就能進入。
等待開通的期間，還是可以到「我的報名」看自己的票券。
身份有三種：一般成員、夥伴、管理員，由管理員調整。想變更身份請聯絡管理員。
平台拿不到你的 Discord 密碼，也讀不到你的私人訊息。'),
('報名活動與付款', 'community', '怎麼報名：在官網「近期活動」點活動，按「立即報名」，選票種、填姓名和 Email 後送出。不登入也能報名。
想在平台上找得到自己的票，建議先用 Discord 登入再報名，或用和 Discord 帳號一樣的 Email 報名。
付費活動用綠界付款，可以刷卡；主辦有開放時，也能用 ATM 轉帳或超商繳費。
刷卡報名的名額會保留 30 分鐘，沒付款就會釋出，要重新報名。ATM 和超商繳費請看票券頁上的期限。
剛付完款狀態沒變時，請等幾分鐘再重新整理。
活動額滿時，如果有開放候補，可以先排候補。有名額時主辦會聯絡你，票券頁也會出現付款按鈕，請在期限內付款。
有折扣碼的話，報名時填入就會折抵。
每場活動的票價、名額和截止時間不同，以該活動的報名頁為準。'),
('票券、報到與退費', 'community', '票券在哪裡：打開官網右上角的「我的報名」。登入 Discord 後，換手機也找得到票；沒登入時，只會顯示用這台裝置報名的票。
怎麼報到：活動當天打開「我的報名」，按「出示入場 QR Code」給工作人員掃描。會場收訊可能不好，建議先截圖。
找不到票：如果用別的 Email 報名，打開那張票券的連結，按「加到我的報名」。連結也不見了，請聯絡主辦單位，提供報名時的姓名和 Email。
怎麼退費：每場活動的退費規定不同，寫在報名頁和票券頁的「退費規定」。要退費請聯絡主辦單位，網站上不能自己申請。
發票：付費報名的發票資訊可以在票券頁查看。'),
('投票與問卷', 'community', '投票：打開左側選單的「投票」，選好選項就能投。結果什麼時候公布，由發起人設定，有隨時、投票後、截止後三種。
問卷：打開左側選單的「問卷」，點想填的問卷。有些問卷不用登入就能填，有些只開放給成員或夥伴。
匿名問卷的回覆不會連到你的名字。
發起投票和建立問卷是夥伴和管理員的功能。
填問卷和投票都能領夜幣，到「夜幣」頁領取。'),
('作品牆投稿', 'community', '作品牆展示成員做的遊戲和作品，不限 Game Jam。itch.io、Steam、App Store、Google Play 或自己網站上的作品都可以投稿。
怎麼投稿：登入後打開「作品牆」，按「投稿作品」，填作品名稱、上傳封面，再貼上作品連結或影片連結，至少要有一個連結。封面用橫式 16:9 最好看。
送出後會由夥伴或管理員審核，通過後出現在作品牆和官網。
被退回時會寫「需要修改」和原因，改好再送出就可以。
上架後再修改內容，作品會先下架，重新審核通過才會再出現。
你可以隨時刪除自己的作品，刪除後無法復原。'),
('夜城街道小遊戲', 'community', '夜城街道是平台裡的橫向卷軸小遊戲，用自己的 Discord 頭像在街上走，會遇到其他在線的成員。登入後從左側選單「夜城街道」進入。
電腦操作：← → 或 A D 走路，空白鍵跳躍，數字鍵 1 到 5 做表情，也有鍵盤快捷鍵可以播語音。
手機操作：畫面會變成橫向，用虛擬搖桿走路，按右邊的按鈕跳躍。
香腸人：在烤香腸攤吃香腸，每根會變身 10 秒。語音連擊每滿 100 下，全街的人會一起變成香腸人 30 秒。
香腸排行榜顯示吃最多的前 10 名。不想上榜，可以在街道的排行榜取消勾選「讓我上榜」。
街道有時會辦限時活動，全街一起變裝或合力烤巨大香腸，時間會顯示在首頁和官網。
被禁聲時不能播語音和發表情，還是可以走動。有疑問請找管理員。'),
('夜幣怎麼賺、怎麼用', 'community', '夜幣是平台裡的點數，不能用錢買，也不能轉給別人。
怎麼賺：每天簽到（連續 7 天有加送）、填問卷、參加投票、參加夜城活動並報到、在夜城街道吃香腸。
要領活動獎勵，請用和 Discord 帳號一樣的 Email 報名，並在現場完成報到。
每天能領的數量有上限。簽到中斷一天就從第 1 天重新開始，換日時間是台北時間午夜 12 點。
問卷、投票和活動的獎勵會保留 30 天，要自己到「夜幣」頁領取。
怎麼用：到「夜幣」頁的商店換香腸人造型、稱號、街道裝飾或實體周邊。兌換後不能退換，實體周邊要和管理員約時間領取。
目前的獎勵數字和商品價格，請看「夜幣」頁。'),
('把網站裝到手機', 'community', '可以把網站加到手機主畫面，像 App 一樣全螢幕使用，不用到 App Store 或 Google Play 下載。
iPhone：用 Safari 打開網站，點「分享」按鈕，往下滑選「加入主畫面」，再按「新增」。
Android：用 Chrome 打開網站，點右上角選單，選「加到主畫面」或「安裝應用程式」，再按「安裝」。
在 LINE、Discord 等 App 裡打開的網頁不能安裝，請先選「用瀏覽器開啟」。
出現新版本提示時，按更新就會換成最新版。'),
('個人資料與隱私', 'community', '平台會留下哪些資料、用在哪裡，都寫在官網頁尾的「隱私權政策」。
想查看、更正或刪除自己的資料，請聯絡夜城的管理員。
使用工具人 AI 時，問題會送到外部 AI 服務 Groq 產生回答，不會附上你的名字。請不要輸入密碼或個人資料。
管理員看得到大家問了什麼，看不到是誰問的。你可以在「工具人 AI」按「刪除紀錄」，刪掉自己的提問。'),
('夥伴工具：活動專案、待辦、行事曆、白板', 'staff', '活動專案：每場活動一頁，集中那場活動的待辦、行程、收支、預算、報名、日誌和白板。夥伴都能新增和編輯，只有管理員能刪除。
活動要出現在官網，要在活動專案勾選「公開到官網」。
待辦：分成待處理、進行中、已完成三欄，拖曳卡片換欄。負責人可以選好幾位，也能設定截止日和優先度。
行事曆：有月、週、列表三種檢視，也會顯示待辦截止日和從 Discord 同步的活動。Discord 的活動只能在 Discord 修改。
白板：沒有邊界的畫布，夥伴可以同時編輯，能貼便利貼、畫圖、放圖片，也有範本。刪除整個白板只有建立者和管理員能做。
在說明裡輸入 @ 可以標記夥伴，對方會收到通知；輸入 # 可以加標籤。
編輯紀錄：可以看到誰在什麼時候改了什麼。'),
('夥伴工具：記帳與代墊', 'staff', '記一筆：在「記帳」新增收入或支出，選類別、活動和付款方式，可以附上收據照片。手機能直接拍照。
代墊：自己先付的錢，在「記帳」的「代墊與還款」分頁按「登記代墊」。代墊不會扣夜城帳戶。
還款：管理員轉帳後登記還款，那幾筆代墊就會標成已還，你也會收到通知。
夥伴只能修改或刪除自己登記的紀錄，管理員可以改全部。
資產帳戶和還款所有夥伴都看得到，只有管理員能新增或修改。
每次新增、修改、刪除都會留下操作紀錄。'),
('夥伴工具：報名管理與現場報到', 'staff', '開放報名：打開活動專案的「報名與報到」分頁，設定票種、價格、名額和截止時間，開放後會產生報名網址。
票種可以設定開賣和停售時間，用來做早鳥票；也可以加折扣碼、候補名單和自訂問題。
現場報到：用手機打開報名與報到分頁，掃描對方的 QR Code，或在名單上找到名字按「報到」。
候補：有名額時按「遞補」，會保留名額 48 小時，再把付款連結傳給對方。
退費只有管理員能做。名單有個人資料，請不要外傳。
活動結束後，管理員和活動負責人可以看「結算報告」分頁，確認報名、收支、問卷重點和還沒收尾的事。'),
('夥伴工具：器材借用', 'staff', '借器材：打開「器材借用」，選器材和日期登記借用或預約。日期不能和別人重疊。
拿到器材時登記借出，還的時候登記歸還，可以寫歸還狀況。
逾期會標成紅色，每天早上 9 點提醒借用人。
「我的借用」可以看自己借了什麼。
夥伴都能新增器材，刪除器材只有管理員能做。'),
('管理員工具', 'admin', '開通成員：到「成員管理」把等待開通的人改成一般成員、夥伴或管理員，也可以發放或扣除夜幣。
Discord 通知、Discord 同步、官網文字、街道語音和街道活動，都在「通知設定」。
改官網首頁：在官網按「編輯官網」，改字、拖曳區塊，按「發布」後訪客才看得到。可以還原最近 20 次發布。
退費：在活動的報名名單按「退費」。信用卡可以用綠界刷退；ATM 和超商付款要自己匯回，再記錄處理狀態。
抽獎：在活動專案的「抽獎」分頁設定獎項，按「開啟大螢幕」投影。空白鍵抽獎，← → 換獎項，F 全螢幕。
數據洞察：看網站流量和成員活躍度。
資料區：放雲端資料夾和常用連結，只有管理員看得到。
工具人 AI：在「資料」新增內容並設定誰能問到，在「大家問了什麼」找出答不出來的問題來補。');
  update public.ai_settings set defaults_added = true where id;
end $seed$;
