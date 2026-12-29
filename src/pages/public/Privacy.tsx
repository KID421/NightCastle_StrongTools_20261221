import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { SiteShell, useSiteData } from './Site'

/** 隱私權政策。平台蒐集的資料有變動時要一起更新 */
export default function PrivacyPage() {
  const { data } = useSiteData()
  useEffect(() => {
    document.title = '隱私權政策｜夜城'
  }, [])
  const discord = data?.links.discord
  const email = data?.links.email

  return (
    <SiteShell title={data?.title} links={data?.links}>
      <Link to="/site" className="site-back">
        <ArrowLeft size={15} /> 回首頁
      </Link>
      <article className="site-legal">
        <h1>隱私權政策</h1>
        <p className="muted">最後更新：2026 年 12 月 28 日</p>
        <p>這個網站和夜城的 Discord 機器人由夜城社群營運。以下說明我們會留下哪些資料、用在哪裡，以及怎麼要求刪除。</p>

        <h2>用 Discord 登入時</h2>
        <p>
          我們會取得你的 Discord ID、名稱、頭像和 Email，以及你在夜城伺服器的暱稱與伺服器頭像，用來建立帳號、顯示你是誰、判斷你能使用哪些功能。我們拿不到你的 Discord 密碼，也讀不到你的私人訊息。
        </p>

        <h2>Discord 機器人讀取的內容</h2>
        <ul>
          <li>夜城伺服器的活動：名稱、說明、時間、地點、封面、有興趣的人數。不讀取是哪些人有興趣。</li>
          <li>伺服器的總人數與在線人數，只有數字。</li>
          <li>你登入後每次開啟網站時，你自己在夜城伺服器的暱稱與頭像，用來更新網站上顯示的名字。只查你本人，不會查其他成員。</li>
          <li>頻道的名稱與權限，用來判斷活動是不是辦在公開頻道。管理員放進「夜城街道」的頻道，會保存頻道代碼、是否有權限限制與年齡限制，用來提供連結；其他頻道不會保存。</li>
        </ul>
        <p>
          機器人不讀取任何頻道的訊息，不保存成員名單，也不會用這些資料分析個人或訓練 AI。活動與人數每天同步一次，在 Discord 取消的活動最晚一天內會從網站移除，需要立即移除可以聯絡我們。活動結束 90 天後會刪除。
        </p>

        <h2>報名活動時</h2>
        <p>
          我們會留下你填寫的暱稱、Email、電話、報名問題的回答、發票資料，以及付款與退費紀錄（銀行轉帳時可能包含匯款紀錄的截圖），也會自動保存你報名當時的 Discord 名稱（在夜城伺服器裡用伺服器暱稱，不在就用 Discord 上的名稱），用來處理報名、報到、退費和開立發票。登入後報名會連到你的帳號，讓你在「我的報名」找到票券；沒登入時，票券代碼會存在你用的瀏覽器裡。付款由綠界科技處理，我們不會取得完整的信用卡號。
        </p>

        <h2>使用網站時</h2>
        <ul>
          <li>你參加的投票與問卷、夜幣、夜城街道的紀錄，以及你在平台上新增或修改的內容。匿名問卷的回覆不會連到你的名字。</li>
          <li>你在夜城街道聊天時說的話：登入的成員都看得到，連同你的名字顯示，保留 24 小時後刪除。你可以隨時收回自己的訊息，管理員也可以收回。</li>
          <li>你自己上傳的街道角色，以及你在開發大樓布置的樓層（介紹、海報、連結與 NPC）：能進街道的成員都看得到，連同你的名字顯示。你可以隨時換掉、移除或退租，管理員也可以收起來。</li>
          <li>你投稿到作品牆的作品：審核通過後，作品內容、圖片和你的顯示名稱會公開在官網。你可以隨時在平台上修改或刪除。</li>
          <li>
            造訪時間、看過的頁面、點擊次數、停留時間、裝置種類與來源網站，用來了解網站的使用情況。沒登入時以瀏覽器裡的隨機代碼區分，登入後會連到你的帳號。我們不記錄你點了什麼內容，這些紀錄保留一年。
          </li>
          <li>網站會在你的瀏覽器儲存登入狀態和顯示設定。</li>
        </ul>

        <h2>使用工具人 AI 或和桌面寵物聊天時</h2>
        <p>
          你輸入的問題、同一段對話的前兩題，以及夜城整理的相關資料，會送到美國公司 Groq 的 AI 服務產生回答，不會附上你的名字或帳號（和寵物聊天時會附上你幫寵物取的名字）。依 Groq
          的服務條款，這些內容不會被拿去訓練 AI，但可能為了排除故障或防止濫用保留最多 30 天。請不要輸入密碼或個人資料。
        </p>
        <p>
          我們保留問題、回答與你的評價 90 天，用來補充資料。管理員在平台上看得到問題內容，看不到是誰問的。你可以隨時在「工具人 AI」刪除自己的紀錄。
        </p>

        <h2>資料放在哪裡、會給誰</h2>
        <p>
          資料存放在 Supabase，網站由 GitHub Pages 提供，付款與發票由綠界科技處理，工具人 AI 的回答由 Groq 產生，字型由 Google Fonts 提供，影片與影片縮圖由 YouTube 提供，部分頭像與活動圖片直接從 Discord 載入。你的瀏覽器連到這些服務時，它們會看到你的 IP 位址。我們不出售資料，也不會提供給廣告商。平台資料依身分限制讀取，後台資料只有夜城的夥伴與管理員看得到。
        </p>

        <p>
          官網的熱門影片使用 YouTube API 服務，只讀取夜城頻道的公開影片與觀看次數，不讀取訪客的 YouTube 資料。播放影片時適用{' '}
          <a className="link" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer noopener">
            YouTube 服務條款
          </a>
          與{' '}
          <a className="link" href="https://policies.google.com/privacy" target="_blank" rel="noreferrer noopener">
            Google 隱私權政策
          </a>
          。
        </p>

        <h2>查詢、更正或刪除</h2>
        <p>
          你可以要求查看、更正或刪除自己的資料，也可以要求移除提到你的活動或文章。請
          {discord ? (
            <>
              到{' '}
              <a className="link" href={discord} target="_blank" rel="noreferrer noopener">
                夜城 Discord
              </a>{' '}
              聯絡管理員
            </>
          ) : (
            '到夜城 Discord 聯絡管理員'
          )}
          {email && (
            <>
              ，或寄信到{' '}
              <a className="link" href={`mailto:${email}`}>
                {email}
              </a>
            </>
          )}
          。帳務與發票等法律要求保存的紀錄，會保留到規定的期限。
        </p>
        <p>內容有變動時會更新這一頁和上方的日期。</p>
      </article>
    </SiteShell>
  )
}
