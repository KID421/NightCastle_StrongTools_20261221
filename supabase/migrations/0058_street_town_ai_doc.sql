-- 0058：夜城街道改成 2.5D 小鎮後，更新工具人 AI 的街道說明
-- 只換掉預設內容裡過時的句子；管理員自己改過的部分不會動。可以重複執行。
update public.ai_docs
set content = replace(
      replace(
        replace(content, '夜城街道是平台裡的橫向卷軸小遊戲', '夜城街道是平台裡的 2.5D 小鎮遊戲'),
        '電腦操作：← → 或 A D 走路', '電腦操作：方向鍵或 W A S D 往八個方向走路'),
      '用虛擬搖桿走路，', '把虛擬搖桿往想去的方向推就會走路，')
where title = '夜城街道小遊戲'
  and (content like '%橫向卷軸小遊戲%' or content like '%← → 或 A D 走路%' or content like '%用虛擬搖桿走路，%');
