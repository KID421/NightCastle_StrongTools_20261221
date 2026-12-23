import { useEffect, useState } from 'react'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as InstallPromptEvent
    listeners.forEach((l) => l())
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    listeners.forEach((l) => l())
  })
}

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

export const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

const isAndroid = () => /android/i.test(navigator.userAgent)

/** LINE、Discord、Facebook、Instagram 等 App 的內建瀏覽器，不能加到主畫面 */
const isInApp = () => /\bLine\/|Discord|FBAN|FBAV|Instagram|; wv\)/i.test(navigator.userAgent)

export type InstallGuide = 'in-app' | 'ios' | 'android'

/**
 * 是否能顯示「安裝 App」：瀏覽器有提供原生安裝視窗就用它。
 * Chrome 在關掉過安裝視窗、裝過 App 等情況不會提供，iPhone 則從來沒有，
 * 所以手機上一律保留按鈕，改成顯示操作說明。
 */
export function useInstall() {
  const [, force] = useState(0)
  useEffect(() => {
    const l = () => force((n) => n + 1)
    listeners.add(l)
    return () => void listeners.delete(l)
  }, [])
  const canPrompt = !isStandalone() && deferred !== null
  const guide: InstallGuide = isInApp() ? 'in-app' : isIOS() ? 'ios' : 'android'
  return {
    canPrompt,
    available: canPrompt || (!isStandalone() && (isIOS() || isAndroid())),
    guide,
    install: async () => {
      if (!deferred) return false
      await deferred.prompt()
      const { outcome } = await deferred.userChoice
      deferred = null
      force((n) => n + 1)
      return outcome === 'accepted'
    },
  }
}
