import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { petGreeting, petLine, usePetPrefs } from '../../lib/pet'
import { useStreetLooks } from '../../lib/streetLooks'
import { PET_W, startPet, type PetAct, type PetEngine } from './engine'
import PetChat from './PetChat'
import PetGuest from './PetGuest'
import './pet.css'

const GREETED = 'nc_pet_greeted'
/** 沒事做的時候多久說一句話 */
const CHATTER_MS = 4 * 60_000

/** 桌面寵物：在畫面底部走動，點一下打開聊天。官網的訪客也看得到，但登入開通後才能聊天 */
export default function Pet() {
  const { profile, guestLimited } = useAuth()
  const { name } = usePetPrefs()
  const member = !!profile && profile.role !== 'pending' && !guestLimited
  const { looks, reload } = useStreetLooks(member)
  const inShop = useLocation().pathname === '/coins'
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<PetEngine | null>(null)
  const [line, setLine] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  // 關掉視窗後保留元件，回答還沒回來也不會不見
  const [opened, setOpened] = useState(false)
  const [anchor, setAnchor] = useState(0)
  const openRef = useRef(false)
  const memberRef = useRef(member)
  useEffect(() => {
    memberRef.current = member
  }, [member])

  const say = useCallback((text: string, ms = 3500) => {
    setLine(text)
    engine.current?.setTalking(Math.min(ms, 1800))
  }, [])
  useEffect(() => {
    if (!line) return
    const t = setTimeout(() => setLine(null), 4000)
    return () => clearTimeout(t)
  }, [line])

  const measure = () => setAnchor((root.current?.getBoundingClientRect().left ?? 0) + PET_W / 2)
  const toggle = useCallback((next: boolean) => {
    openRef.current = next
    if (next) {
      measure()
      setOpened(true)
      setLine(null)
    }
    setOpen(next)
    engine.current?.setStill(next)
  }, [])

  useEffect(() => {
    const e = startPet(root.current!, button.current!, canvas.current!, {
      onTap: () => toggle(!openRef.current),
      onGrab: () => say(petLine('grab')),
      onLand: () => {
        measure()
        say(petLine('land'))
      },
      onWake: () => say(petLine('wake')),
    })
    engine.current = e
    const timers = [
      setInterval(() => {
        if (!openRef.current && !e.asleep() && document.visibilityState === 'visible') say(petLine(memberRef.current ? 'idle' : 'site'))
      }, CHATTER_MS),
    ]
    if (!sessionStorage.getItem(GREETED))
      timers.push(
        setTimeout(() => {
          sessionStorage.setItem(GREETED, '1')
          if (!openRef.current) say(petGreeting())
        }, 1200),
      )
    return () => {
      timers.forEach(clearTimeout)
      e.destroy()
      engine.current = null
    }
  }, [say, toggle])

  // 裝備的香腸人造型；從商店離開時重讀，換了造型馬上看得到
  const skin = looks.find((l) => l.user_id === profile?.id)?.skin ?? null
  useEffect(() => engine.current?.setSkin(skin), [skin])
  const wasInShop = useRef(inShop)
  useEffect(() => {
    if (wasInShop.current && !inShop) void reload()
    wasInShop.current = inShop
  }, [inShop, reload])

  const act = (a: PetAct) => {
    engine.current?.act(a)
    say(petLine(a))
  }

  const close = () => {
    toggle(false)
    button.current?.focus({ preventScroll: true })
  }

  return (
    <>
      <div ref={root} className="pet">
        {line && (
          <div className={`pet-bubble ${open ? (anchor > window.innerWidth / 2 ? 'on-left' : 'on-right') : ''}`} role="status">
            {line}
          </div>
        )}
        <button ref={button} className="pet-body" aria-label={member ? `和${name}聊天` : `和${name}玩`} aria-expanded={open}>
          <canvas ref={canvas} aria-hidden />
        </button>
      </div>
      {open && !member && <PetGuest anchor={anchor} pending={!!profile} limited={guestLimited} onAct={act} onClose={close} />}
      {opened && member && (
        <PetChat
          open={open}
          anchor={anchor}
          onAct={act}
          onClose={close}
          onThinking={(v) => engine.current?.setThinking(v)}
          onAnswer={(text) => {
            engine.current?.setTalking(Math.min(6000, text.length * 60))
            if (!openRef.current) say('我想好了，點我看回答')
          }}
        />
      )}
    </>
  )
}
