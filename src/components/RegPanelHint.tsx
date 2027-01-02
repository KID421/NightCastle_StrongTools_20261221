import { MessageCircle } from 'lucide-react'
import { useRegPanelUrl } from '../lib/regLink'

/** 沒登入時的另一個入口：到 Discord 按按鈕拿專用連結。還沒發送按鈕時不顯示 */
export default function RegPanelHint() {
  const url = useRegPanelUrl(true)
  if (!url) return null
  return (
    <div className="panel my-regs-login">
      <div>
        <strong>手機不方便登入？</strong>
        <p className="muted small-text">到夜城的 Discord 按「報名與點餐」，機器人會給你專用連結，打開就能用，不用登入。</p>
      </div>
      <a className="button-like" href={url} target="_blank" rel="noreferrer noopener">
        <MessageCircle size={15} /> 到 Discord 拿連結
      </a>
    </div>
  )
}
