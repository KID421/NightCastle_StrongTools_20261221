import { EllipsisVertical, Share } from 'lucide-react'
import type { InstallGuide } from '../lib/pwa'

/** 瀏覽器沒有提供安裝視窗時，教使用者自己加到主畫面 */
export default function InstallHelp({ guide, onClose }: { guide: InstallGuide; onClose: () => void }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal install-help" onClick={(e) => e.stopPropagation()}>
        <h3>加到手機主畫面</h3>
        {guide === 'in-app' && (
          <ol>
            <li>你現在用的是 LINE、Discord 等 App 裡的瀏覽器，不能加到主畫面。</li>
            <li>
              從右上角或右下角的選單，選「用瀏覽器開啟」，改用 <strong>Safari</strong>（iPhone）或 <strong>Chrome</strong>
              （Android）打開。
            </li>
            <li>打開後再按一次「安裝到手機主畫面」。</li>
          </ol>
        )}
        {guide === 'ios' && (
          <ol>
            <li>
              用 <strong>Safari</strong> 打開這個網站。
            </li>
            <li>
              點「分享」按鈕 <Share size={15} />。沒看到的話，先點網址列旁的「⋯」。
            </li>
            <li>往下滑，選「加入主畫面」，再按「新增」。</li>
          </ol>
        )}
        {guide === 'android' && (
          <ol>
            <li>
              用 <strong>Chrome</strong> 打開這個網站，點右上角的選單 <EllipsisVertical size={15} />。
            </li>
            <li>選「加到主畫面」或「安裝應用程式」。</li>
            <li>按「安裝」確認。</li>
          </ol>
        )}
        <p className="muted small-text">
          已經裝過的話，直接從主畫面或應用程式清單的「夜城工具人」圖示打開，就會像 App 一樣全螢幕使用。
        </p>
        <div className="modal-actions">
          <button onClick={onClose}>知道了</button>
        </div>
      </div>
    </div>
  )
}
