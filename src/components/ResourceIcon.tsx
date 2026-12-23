import { FolderOpen, Link2 } from 'lucide-react'
import { isImageIcon } from '../lib/resources'

/** 資料區項目的圖示：自訂圖片、表情符號，沒設定時依連結顯示資料夾或連結 */
export default function ResourceIcon({ icon, url, size = 56 }: { icon: string | null; url: string; size?: number }) {
  const Default = /folder|drive\./i.test(url) ? FolderOpen : Link2
  return (
    <span className="res-icon" style={{ width: size, height: size, fontSize: size * 0.55 }} aria-hidden="true">
      {isImageIcon(icon) ? <img src={icon!} alt="" /> : icon ? icon : <Default size={size * 0.5} />}
    </span>
  )
}
