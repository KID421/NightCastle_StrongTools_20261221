/** 夜城的社群連結（app_settings.site_links）。官網首頁、頁尾和設定頁共用，順序就是顯示順序 */
export const siteLinks: { key: string; label: string; hint: string; placeholder: string; social?: boolean }[] = [
  { key: 'discord', label: 'Discord', hint: '加入夜城，一起聊天', placeholder: 'https://discord.gg/…', social: true },
  { key: 'youtube', label: 'YouTube', hint: '訂閱頻道看影片', placeholder: 'https://www.youtube.com/@…', social: true },
  { key: 'instagram', label: 'Instagram', hint: '活動照片與近況', placeholder: 'https://www.instagram.com/…', social: true },
  { key: 'threads', label: 'Threads（脆）', hint: '日常動態', placeholder: 'https://www.threads.com/@…', social: true },
  { key: 'bahamut', label: '巴哈姆特', hint: '夜城公會', placeholder: 'https://guild.gamer.com.tw/guild.php?gsn=…', social: true },
  { key: 'facebook', label: 'Facebook', hint: '粉絲專頁', placeholder: 'https://www.facebook.com/…', social: true },
  { key: 'website', label: '其他網站', hint: '', placeholder: 'https://…' },
  { key: 'email', label: 'Email', hint: '', placeholder: 'hello@example.com' },
]
