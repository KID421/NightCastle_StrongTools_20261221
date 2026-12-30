-- 0087：夜城街道翻修後，更新工具人 AI 的街道說明
-- 只換掉預設內容裡過時的句子，並補上一段新街道的介紹；管理員自己改過的部分不會動。可以重複執行。
-- 需要先執行過 0052。沒執行時街道照常使用，只有 AI 會回答舊的操作方式。
update public.ai_docs
set content = replace(
      replace(
        replace(content, '用自己的 Discord 頭像在街上走', '用自己的像素角色在街上走'),
        '往八個方向走路，空白鍵跳躍', '往八個方向走路，按住 Shift 跑步，空白鍵跳躍'),
      '按右邊的按鈕跳躍。', '按右邊的按鈕跳躍，旁邊的「跑」可以切換跑步。')
where title = '夜城街道小遊戲'
  and (content like '%用自己的 Discord 頭像在街上走%'
    or content like '%往八個方向走路，空白鍵跳躍%'
    or content like '%按右邊的按鈕跳躍。%');

update public.ai_docs
set content = content || E'\n\n新版街道：從掛著夜城 LOGO 的城牆出發，往右依序是頻道佈告欄、貓貓大樓、市集（籌備中）和夜城開發者大樓。天色跟著臺灣的真實時間變化。走進開發者大樓是一樓大廳，每一層入口都有傳送門，可以選擇要去的樓層；每層樓由一位夥伴或管理員布置。上傳的自訂角色預設不顯示，可以在街道選單打開「顯示自訂角色」。'
where title = '夜城街道小遊戲'
  and content not like '%新版街道：%';
