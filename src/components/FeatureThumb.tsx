import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/**
 * 「所有功能」頁的縮圖：依各頁實際版面畫的示意圖（320×180）。
 * 程式庫是公開的，這裡不要放真實成員、活動或連結。
 */
const V = '#8b7bff' // 紫（重點色）
const G = '#3ec47e'
const R = '#f0746b'
const Y = '#f2a93b'
const B = '#4aa3e8'
const GOLD = '#f5c451'
const P = '#1b1d2c' // 卡片
const L = '#30334a' // 線與未填滿
const T = '#a9abc4' // 文字
const D = '#4c4f69' // 次要文字

/** 圓角方塊 */
const Box = ({ x, y, w, h, c = P, r = 6, o }: { x: number; y: number; w: number; h: number; c?: string; r?: number; o?: number }) => (
  <rect x={x} y={y} width={w} height={h} rx={r} fill={c} opacity={o} />
)
/** 一行文字 */
const Ln = ({ x, y, w, c = D, h = 6 }: { x: number; y: number; w: number; c?: string; h?: number }) => (
  <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={c} />
)
const Dot = ({ x, y, r = 7, c = L }: { x: number; y: number; r?: number; c?: string }) => <circle cx={x} cy={y} r={r} fill={c} />
const Tick = ({ x, y, c = '#fff', s = 1 }: { x: number; y: number; c?: string; s?: number }) => (
  <path d={`M${x - 5 * s} ${y}l${3.5 * s} ${4 * s}l${6.5 * s} ${-8 * s}`} fill="none" stroke={c} strokeWidth={2.4 * s} strokeLinecap="round" strokeLinejoin="round" />
)
const Person = ({ x, y, c, s = 1 }: { x: number; y: number; c: string; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} fill={c}>
    <circle cy={-9} r={8} />
    <path d="M-14 16a14 14 0 0 1 28 0z" />
  </g>
)
const range = (n: number) => Array.from({ length: n }, (_, i) => i)

const BoardArt = () => (
  <>
    {range(8).map((i) => range(5).map((j) => <Dot key={`${i}-${j}`} x={20 + i * 40} y={14 + j * 38} r={1.6} />))}
    <g transform="rotate(-4 66 62)">
      <Box x={34} y={30} w={64} h={64} c="#ffe98a" r={3} />
      <Ln x={43} y={46} w={44} c="#8a7a34" />
      <Ln x={43} y={59} w={30} c="#8a7a34" />
    </g>
    <g transform="rotate(3 70 134)">
      <Box x={42} y={106} w={56} h={56} c="#ffc2d9" r={3} />
      <Ln x={50} y={122} w={36} c="#96506c" />
    </g>
    <path d="M106 62C130 62 126 88 146 88M104 134c24 0 20-34 42-34M224 92h30" fill="none" stroke={T} strokeWidth={2.5} strokeLinecap="round" />
    <path d="M248 86l8 6-8 6" fill="none" stroke={T} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    <rect x={150} y={68} width={72} height={48} rx={10} fill="#2b2650" stroke={V} strokeWidth={2.5} />
    <Ln x={166} y={89} w={40} c={T} />
    <Box x={260} y={64} w={44} h={56} c="#b5e0ff" r={3} />
    <Ln x={267} y={80} w={28} c="#3d6d8f" />
    <path d="M196 130l5 22 6-8 10-1z" fill={G} />
    <Box x={214} y={148} w={40} h={14} c={G} r={7} />
  </>
)

const thumbs: Record<string, ReactNode> = {
  // 總覽：四個數字卡＋三欄清單
  '/': (
    <>
      <Ln x={20} y={18} w={78} h={10} c={T} />
      {[V, R, B, G].map((c, i) => (
        <g key={c}>
          <Box x={20 + i * 71} y={42} w={64} h={36} />
          <Dot x={33 + i * 71} y={60} r={6} c={c} />
          <Ln x={45 + i * 71} y={56} w={28} h={8} c={T} />
        </g>
      ))}
      {range(3).map((i) => (
        <g key={i}>
          <Box x={20 + i * 95} y={88} w={88} h={92} />
          {range(4).map((j) => (
            <g key={j}>
              <Box x={30 + i * 95} y={101 + j * 19} w={4} h={11} r={2} c={[V, Y, G, B][(i + j) % 4]} />
              <Ln x={40 + i * 95} y={103 + j * 19} w={[52, 38, 46, 30][(i * 2 + j) % 4]} />
            </g>
          ))}
        </g>
      ))}
    </>
  ),
  // 最新消息：置頂大文章＋列表
  '/news': (
    <>
      <Box x={20} y={20} w={174} h={160} />
      <path d="M20 26a6 6 0 0 1 6-6h162a6 6 0 0 1 6 6v74H20z" fill="#3b2f86" />
      <g transform="translate(107 60) rotate(-12)" fill="#fff">
        <path d="M-24-8h14l24-14v44l-24-14h-14z" />
        <path d="M-18 10h9l4 15h-9z" />
        <path d="M20-9a12 12 0 0 1 0 18" fill="none" stroke={GOLD} strokeWidth={4} strokeLinecap="round" />
      </g>
      <Ln x={34} y={114} w={112} h={10} c={T} />
      <Ln x={34} y={134} w={140} />
      <Ln x={34} y={148} w={118} />
      {range(3).map((i) => (
        <g key={i}>
          <Box x={204} y={20 + i * 55} w={96} h={47} />
          <Box x={212} y={28 + i * 55} w={26} h={31} r={4} c={[B, G, Y][i]} o={0.75} />
          <Ln x={246} y={33 + i * 55} w={44} c={T} />
          <Ln x={246} y={46 + i * 55} w={32} />
        </g>
      ))}
    </>
  ),
  // 白板與活動白板：便利貼、圖形和連線
  '/boards': <BoardArt />,
  boards: <BoardArt />,
  // 工具人 AI：對話
  '/ai': (
    <>
      <Box x={150} y={18} w={150} h={32} c={V} r={12} />
      <Ln x={166} y={31} w={112} c="#fff" />
      <path d="M44 64v-8" stroke={V} strokeWidth={3} />
      <Dot x={44} y={53} r={4} c={GOLD} />
      <Box x={26} y={64} w={36} h={30} r={9} c={V} />
      <Dot x={37} y={79} r={3.5} c="#fff" />
      <Dot x={51} y={79} r={3.5} c="#fff" />
      <Box x={74} y={64} w={186} h={66} r={12} />
      <Ln x={90} y={79} w={148} c={T} />
      <Ln x={90} y={94} w={122} c={T} />
      <Box x={90} y={109} w={58} h={12} r={6} c={L} />
      <Box x={20} y={146} w={236} h={26} r={9} />
      <Ln x={34} y={156} w={90} />
      <Box x={264} y={146} w={36} h={26} r={9} c={V} />
      <path d="M275 152l15 7-15 7 3-7z" fill="#fff" />
    </>
  ),
  // 投票：選項長條
  '/polls': (
    <>
      <Ln x={34} y={22} w={120} h={10} c={T} />
      {[0.82, 0.5, 0.28].map((v, i) => (
        <g key={v}>
          <Box x={34} y={48 + i * 40} w={252} h={30} r={8} />
          <Box x={34} y={48 + i * 40} w={252 * v} h={30} r={8} c={i ? L : V} />
          <Ln x={62} y={60 + i * 40} w={[70, 48, 34][i]} c={i ? T : '#fff'} />
          <circle cx={48} cy={63 + i * 40} r={6.5} fill={i ? 'none' : '#fff'} stroke={i ? T : '#fff'} strokeWidth={2} />
          {i === 0 && <Tick x={47.5} y={63} c={V} s={0.7} />}
        </g>
      ))}
    </>
  ),
  // 問卷：題目卡片
  '/surveys': (
    <>
      <Box x={64} y={16} w={192} h={44} />
      <Box x={64} y={16} w={192} h={6} r={3} c={V} />
      <Ln x={80} y={34} w={96} h={10} c={T} />
      <Box x={64} y={68} w={192} h={62} />
      <Ln x={80} y={79} w={110} c={T} />
      {range(5).map((i) => (
        <path
          key={i}
          transform={`translate(${91 + i * 28} 109) scale(1.05)`}
          d="M0-10l3 6.6 7.2.8-5.4 4.8 1.5 7.1L0 5.7l-6.3 3.6 1.5-7.1-5.4-4.8 7.2-.8z"
          fill={i < 4 ? GOLD : L}
        />
      ))}
      <Box x={64} y={138} w={192} h={42} />
      <Dot x={85} y={152} r={5} c={V} />
      <Ln x={98} y={149} w={84} />
      <Dot x={85} y={168} r={5} />
      <Ln x={98} y={165} w={62} />
    </>
  ),
  // 作品牆：遊戲封面
  '/works': (
    <>
      {[
        ['#2a1f5c', V],
        ['#5a2436', R],
        ['#123f45', G],
        ['#173a5e', B],
        ['#54350f', Y],
        ['#1d2a5a', '#7f9bff'],
      ].map(([bg, c], i) => {
        const x = 20 + (i % 3) * 96
        const y = 18 + Math.floor(i / 3) * 84
        return (
          <g key={bg}>
            <Box x={x} y={y} w={88} h={76} />
            <Box x={x} y={y} w={88} h={50} c={bg} />
            {i === 0 && <path d={`M${x + 34} ${y + 14}l24 12-24 12z`} fill={c} />}
            {i === 1 && <path d={`M${x + 44} ${y + 38}c-26-16-12-32 0-20c12-12 26 4 0 20z`} fill={c} />}
            {i === 2 && <path d={`M${x + 10} ${y + 44}l20-28 14 18 10-12 24 22z`} fill={c} />}
            {i === 3 && range(5).map((j) => <Box key={j} x={x + 18 + (j % 3) * 18} y={y + 9 + Math.floor(j / 3) * 18} w={15} h={15} r={3} c={c} o={1 - j * 0.14} />)}
            {i === 4 && <circle cx={x + 44} cy={y + 25} r={14} fill="none" stroke={c} strokeWidth={6} />}
            {i === 5 && <path d={`M${x + 44} ${y + 8}l14 32-14-8-14 8z`} fill={c} />}
            <Ln x={x + 10} y={y + 60} w={[52, 40, 58, 46, 36, 50][i]} c={T} />
          </g>
        )
      })}
    </>
  ),
  // 活動專案：專案卡與進度
  '/projects': (
    <>
      {[V, Y, G, B].map((c, i) => {
        const x = 20 + (i % 2) * 144
        const y = 18 + Math.floor(i / 2) * 82
        return (
          <g key={c}>
            <Box x={x} y={y} w={136} h={74} />
            <Box x={x} y={y + 10} w={4} h={54} r={2} c={c} />
            <Ln x={x + 16} y={y + 14} w={[74, 56, 66, 48][i]} h={9} c={T} />
            <Ln x={x + 16} y={y + 31} w={42} />
            <Ln x={x + 16} y={y + 54} w={78} h={7} c={L} />
            <Ln x={x + 16} y={y + 54} w={[50, 22, 78, 34][i]} h={7} c={c} />
            <Dot x={x + 120} y={y + 56} r={8} c={L} />
          </g>
        )
      })}
    </>
  ),
  // 待辦：三欄看板，中間一張正在拖曳
  '/todos': (
    <>
      {[D, Y, G].map((c, i) => (
        <g key={c}>
          <Box x={20 + i * 96} y={18} w={88} h={150} r={8} c="#151724" />
          <Dot x={32 + i * 96} y={32} r={4} c={c} />
          <Ln x={41 + i * 96} y={29} w={34} c={T} />
        </g>
      ))}
      {[
        [27, 46, R],
        [27, 82, B],
        [27, 118, Y],
        [123, 46, Y],
        [219, 46, G],
        [219, 82, G],
      ].map(([x, y, c]) => (
        <g key={`${x}-${y}`}>
          <Box x={+x} y={+y} w={74} h={30} r={5} c="#22253a" />
          <Box x={+x} y={+y} w={4} h={30} r={2} c={String(c)} />
          <Ln x={+x + 11} y={+y + 8} w={46} h={5} c={T} />
          <Ln x={+x + 11} y={+y + 18} w={24} h={5} />
        </g>
      ))}
      <g transform="rotate(-6 164 104)">
        <Box x={123} y={90} w={78} h={34} r={6} c={V} />
        <Ln x={134} y={99} w={48} h={5} c="#fff" />
        <Ln x={134} y={110} w={28} h={5} c="#c9c1ff" />
      </g>
    </>
  ),
  // 行事曆：月曆與橫跨多天的活動
  '/calendar': (
    <>
      {range(35).map((i) => {
        const x = 20 + (i % 7) * 40.4
        const y = 16 + Math.floor(i / 7) * 30
        return (
          <g key={i}>
            <rect x={x} y={y} width={38} height={28} rx={3} fill={P} />
            <Ln x={x + 5} y={y + 5} w={7} h={4} c={i < 2 || i > 32 ? L : D} />
          </g>
        )
      })}
      <Dot x={150} y={84} r={8} c={V} />
      <Box x={103} y={60} w={114} h={10} r={3} c={G} />
      <Box x={183} y={90} w={117} h={10} r={3} c={Y} />
      <Box x={20} y={120} w={74} h={10} r={3} c={Y} />
      <Box x={143} y={120} w={35} h={10} r={3} c={B} />
      <Box x={63} y={30} w={35} h={10} r={3} c={V} />
      <Box x={223} y={150} w={77} h={10} r={3} c={R} />
    </>
  ),
  // 記帳：餘額、收支長條、明細
  '/ledger': (
    <>
      <Box x={20} y={18} w={136} h={50} c="#2b2559" />
      <text x={32} y={52} fontSize={24} fill="#fff">
        NT$
      </text>
      <Ln x={86} y={38} w={56} h={12} c="#fff" />
      <Box x={164} y={18} w={136} h={50} />
      <Ln x={176} y={31} w={34} />
      <Ln x={176} y={47} w={62} h={9} c={G} />
      <Box x={20} y={76} w={136} h={104} />
      {[38, 52, 30, 66, 44].map((h, i) => (
        <g key={h}>
          <Box x={33 + i * 24} y={166 - h} w={8} h={h} r={2} c={G} />
          <Box x={42 + i * 24} y={166 - [24, 36, 42, 30, 20][i]} w={8} h={[24, 36, 42, 30, 20][i]} r={2} c={R} />
        </g>
      ))}
      <Box x={164} y={76} w={136} h={104} />
      {range(5).map((i) => (
        <g key={i}>
          <Ln x={176} y={90 + i * 18} w={[52, 40, 60, 36, 48][i]} />
          <Ln x={288 - [32, 24, 38, 28, 24][i]} y={90 + i * 18} w={[32, 24, 38, 28, 24][i]} c={i % 3 ? R : G} />
        </g>
      ))}
    </>
  ),
  // 器材借用：投影機、相機、喇叭與狀態
  '/equipment': (
    <>
      {range(3).map((i) => (
        <g key={i}>
          <Box x={20 + i * 96} y={24} w={88} h={132} r={8} />
          <Box x={28 + i * 96} y={32} w={72} h={68} r={5} c="#262a42" />
          <Ln x={30 + i * 96} y={112} w={[50, 40, 56][i]} c={T} />
          <Box x={30 + i * 96} y={128} w={[36, 44, 36][i]} h={14} r={7} c={[G, Y, G][i]} />
        </g>
      ))}
      <Box x={40} y={54} w={48} h={26} r={5} c={T} />
      <Dot x={74} y={67} r={9} c="#0e0f19" />
      <Dot x={74} y={67} r={5} c={B} />
      <path d="M46 80h6v6h-6zM76 80h6v6h-6z" fill={T} />
      <Box x={136} y={52} w={48} h={34} r={5} c={T} />
      <path d="M150 52l4-7h12l4 7z" fill={T} />
      <Dot x={160} y={69} r={12} c="#0e0f19" />
      <Dot x={160} y={69} r={7} c={V} />
      <Box x={240} y={38} w={32} h={56} r={5} c={T} />
      <Dot x={256} y={52} r={6} c="#0e0f19" />
      <Dot x={256} y={76} r={11} c="#0e0f19" />
      <Dot x={256} y={76} r={5} c={R} />
    </>
  ),
  // 夜城街道：斜俯視的小鎮、河與橋，兩個角色
  '/street': (
    <>
      <rect width={320} height={180} fill="#a9ba5c" />
      <rect width={320} height={52} fill="#e9cd8a" />
      {[14, 128, 176, 296].map((x, i) => (
        <g key={x}>
          <circle cx={x} cy={48 + (i % 2) * 6} r={24} fill={i % 3 ? '#7a9e3e' : '#8aac42'} />
          <circle cx={x - 7} cy={40 + (i % 2) * 6} r={13} fill="#a9c653" />
        </g>
      ))}
      <path d="M0 104h320v46H0z" fill="#dcc497" />
      {range(22).map((i) => (
        <Box key={i} x={((i * 31) % 320) - 4} y={108 + (i % 4) * 10} w={22} h={7} r={2} c={i % 3 ? '#e8d3a8' : '#cdb386'} />
      ))}
      <path d="M206 30h40l26 150h-62z" fill="#3f7480" />
      {range(7).map((i) => (
        <Ln key={i} x={216 + (i % 3) * 12} y={48 + i * 19} w={12} c="#a9d0cc" />
      ))}
      <path d="M196 106q38-22 74 0l4 40q-40-22-78 0z" fill="#b5533a" />
      <path d="M194 104q40-24 78 0M192 144q42-24 84 0" fill="none" stroke="#d98a5c" strokeWidth={6} strokeLinecap="round" />
      <rect x={40} y={62} width={72} height={44} fill="#f3e3c3" />
      <path d="M28 66l48-42 48 42z" fill="#2f8f8c" />
      <Box x={50} y={78} w={16} h={14} r={1} c="#ffd07a" />
      <Box x={86} y={78} w={16} h={14} r={1} c="#ffd07a" />
      <Box x={70} y={80} w={12} h={26} r={1} c="#94503a" />
      {[
        [120, 142, B],
        [164, 128, '#ef6fae'],
      ].map(([x, y, c]) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <ellipse cx={8} cy={0} rx={16} ry={4} fill="#8f7f66" opacity={0.5} />
          <path d="M-7-12h5V0h-5zM2-12h5V0H2z" fill="#2c1c33" />
          <rect x={-10} y={-32} width={20} height={22} rx={6} fill={String(c)} />
          <circle cy={-42} r={12} fill="#ffe0c2" stroke="#2c1c33" strokeWidth={2} />
          <circle cx={-3} cy={-42} r={1.8} fill="#1a1640" />
          <circle cx={5} cy={-42} r={1.8} fill="#1a1640" />
        </g>
      ))}
    </>
  ),
  // 夜幣：大金幣與七天簽到
  '/coins': (
    <>
      <circle cx={160} cy={62} r={40} fill="#b9862a" />
      <circle cx={160} cy={58} r={40} fill={GOLD} />
      <circle cx={160} cy={58} r={31} fill="none" stroke="#b9862a" strokeWidth={3} />
      <path d="M169 40a20 20 0 1 0 8 26a16 16 0 0 1-8-26z" fill="#8a5f13" />
      {range(7).map((i) => (
        <g key={i}>
          <Box x={22 + i * 40} y={118} w={36} h={44} r={6} c={i < 4 ? '#4a3c1a' : P} />
          {i < 4 ? <Tick x={39.5 + i * 40} y={140} c={GOLD} /> : <Dot x={40 + i * 40} y={140} r={3} c={D} />}
        </g>
      ))}
      <rect x={142} y={118} width={36} height={44} rx={6} fill="none" stroke={GOLD} strokeWidth={2} />
    </>
  ),
  // 編輯紀錄：時間軸
  '/activity': (
    <>
      <path d="M44 14v166" stroke={L} strokeWidth={3} />
      {[G, Y, V, R].map((c, i) => (
        <g key={c}>
          <Dot x={44} y={36 + i * 40} r={9} c={c} />
          <Box x={66} y={20 + i * 40} w={234} h={33} />
          <Ln x={78} y={33 + i * 40} w={36} h={7} c={T} />
          <Box x={122} y={29 + i * 40} w={34} h={14} r={7} c={c} o={0.35} />
          <Ln x={164} y={33 + i * 40} w={[92, 70, 104, 60][i]} h={7} />
        </g>
      ))}
    </>
  ),
  // 資料區：資料夾圖示
  '/resources': (
    <>
      {[V, B, Y, G, R, L].map((c, i) => {
        const x = 20 + (i % 3) * 96
        const y = 18 + Math.floor(i / 3) * 84
        return (
          <g key={c}>
            <Box x={x} y={y} w={88} h={76} />
            <path transform={`translate(${x + 22} ${y + 14})`} d="M4 0h12l5 6h19a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4z" fill={c} />
            <Ln x={x + 20} y={y + 58} w={48} c={T} />
          </g>
        )
      })}
    </>
  ),
  // 數據洞察：折線圖與熱力圖
  '/insights': (
    <>
      <Box x={20} y={18} w={184} h={144} />
      {range(3).map((i) => (
        <path key={i} d={`M32 ${54 + i * 34}h160`} stroke={L} strokeWidth={1} />
      ))}
      <path d="M32 116l27-24 26 14 27-44 27 22 26-40 27 18v84H32z" fill={V} opacity={0.25} />
      <path d="M32 116l27-24 26 14 27-44 27 22 26-40 27 18" fill="none" stroke={V} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />
      <Dot x={165} y={44} r={6} c="#fff" />
      <Box x={212} y={18} w={88} h={68} />
      {[52, 38, 26].map((w, i) => (
        <Ln key={w} x={224} y={33 + i * 16} w={w + 10} h={8} c={i ? '#5b4fc0' : V} />
      ))}
      <Box x={212} y={94} w={88} h={68} />
      {range(24).map((i) => (
        <Box key={i} x={221 + (i % 6) * 12} y={105 + Math.floor(i / 6) * 12} w={10} h={10} r={2} c={V} o={0.15 + ((i * 7) % 11) / 13} />
      ))}
    </>
  ),
  // 活躍成員：名次、互動長條與勾選
  '/engagement': (
    <>
      {[190, 142, 104, 70].map((w, i) => (
        <g key={w}>
          <Box x={20} y={16 + i * 39} w={280} h={33} />
          <Dot x={42} y={32.5 + i * 39} r={11} c={[GOLD, T, Y, D][i]} />
          <Box x={64} y={26 + i * 39} w={w} h={13} r={6.5} c={i < 2 ? V : '#5b4fc0'} />
          <Box x={272} y={24 + i * 39} w={17} h={17} r={5} c={i < 3 ? G : L} />
          {i < 3 && <Tick x={280} y={32.5 + i * 39} s={0.8} />}
        </g>
      ))}
    </>
  ),
  // Discord 服務台：建議卡片與按鈕
  '/desk': (
    <>
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <Box x={20} y={18 + i * 50} w={280} h={42} />
          <Dot x={42} y={39 + i * 50} r={10} c={[V, G, Y][i]} />
          <Ln x={62} y={30 + i * 50} w={[92, 70, 108][i]} h={7} c={T} />
          <Ln x={62} y={44 + i * 50} w={[130, 112, 84][i]} />
          <Box x={232} y={29 + i * 50} w={54} h={20} c={[V, G, L][i]} r={10} />
        </g>
      ))}
    </>
  ),
  // 可疑新成員：放大鏡看其中一位
  '/newcomers': (
    <>
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <Box x={20} y={16 + i * 39} w={280} h={33} />
          <Dot x={42} y={32.5 + i * 39} r={11} c={i === 1 ? Y : L} />
          <Person x={42} y={34 + i * 39} c="#fff" s={0.42} />
          <Ln x={64} y={29 + i * 39} w={[70, 54, 82, 60][i]} h={7} c={i === 1 ? T : D} />
          {i === 1 && <Ln x={128} y={28 + i * 39} w={46} h={9} c={Y} />}
        </g>
      ))}
      <circle cx={216} cy={76} r={34} fill={V} fillOpacity={0.18} stroke={V} strokeWidth={7} />
      <path d="M241 101l28 28" stroke={V} strokeWidth={11} strokeLinecap="round" />
    </>
  ),
  // 成員管理：成員列與身份
  '/members': (
    <>
      {[V, B, G, Y].map((c, i) => (
        <g key={c}>
          <Box x={20} y={16 + i * 39} w={280} h={33} />
          <Dot x={42} y={32.5 + i * 39} r={11} c={c} />
          <Person x={42} y={34 + i * 39} c="#fff" s={0.42} />
          <Ln x={64} y={29 + i * 39} w={[70, 54, 82, 60][i]} h={7} c={T} />
          <Box x={222} y={24 + i * 39} w={64} h={17} r={5} c={L} />
          <Ln x={230} y={30 + i * 39} w={30} h={5} c={T} />
          <path d={`M271 ${30.5 + i * 39}l4 4 4-4`} fill="none" stroke={T} strokeWidth={2} strokeLinecap="round" />
        </g>
      ))}
    </>
  ),
  // 通知設定：開關
  '/settings': (
    <>
      <Box x={20} y={18} w={96} h={144} />
      <path d="M68 58a22 22 0 0 0-22 22v16l-7 12h58l-7-12V80a22 22 0 0 0-22-22z" fill={V} />
      <path d="M60 113a8 8 0 0 0 16 0z" fill={V} />
      <Dot x={88} y={62} r={10} c={R} />
      {[1, 1, 0, 1].map((on, i) => (
        <g key={i}>
          <Box x={124} y={18 + i * 37} w={176} h={32} />
          <Ln x={138} y={31 + i * 37} w={[78, 58, 90, 66][i]} h={7} c={T} />
          <Box x={258} y={26 + i * 37} w={30} h={16} r={8} c={on ? V : L} />
          <Dot x={on ? 280 : 266} y={34 + i * 37} r={6} c="#fff" />
        </g>
      ))}
    </>
  ),
  // 官網編輯器：左側積木、中間畫布、選取框
  '/site-editor': (
    <>
      <rect width={76} height={180} fill={P} />
      {range(8).map((i) => (
        <Box key={i} x={10 + (i % 2) * 30} y={18 + Math.floor(i / 2) * 32} w={26} h={26} r={5} c={i === 3 ? V : L} />
      ))}
      <Box x={92} y={18} w={212} h={54} c="#2b2559" />
      <Ln x={158} y={34} w={80} h={9} c="#fff" />
      <Box x={178} y={52} w={40} h={12} r={6} c={V} />
      <Box x={92} y={84} w={212} h={52} c="#22253a" />
      <Box x={102} y={92} w={70} h={36} r={4} c={B} o={0.7} />
      <Ln x={184} y={99} w={88} c={T} />
      <Ln x={184} y={113} w={66} />
      <rect x={89} y={81} width={218} height={58} rx={7} fill="none" stroke={V} strokeWidth={2.5} />
      {[
        [89, 81],
        [307, 81],
        [89, 139],
        [307, 139],
      ].map(([x, y]) => (
        <rect key={`${x}${y}`} x={x - 4} y={y - 4} width={8} height={8} rx={1.5} fill="#fff" />
      ))}
      <Box x={92} y={150} w={102} h={30} />
      <Box x={202} y={150} w={102} h={30} />
      <path d="M262 118l20 8-9 3.5-3.5 9z" fill="#fff" stroke="#0e0f19" strokeWidth={2} strokeLinejoin="round" transform="translate(4 2)" />
    </>
  ),
  // 個人頁面：大頭像與徽章
  '/me': (
    <>
      <Box x={20} y={18} w={280} h={70} />
      <Dot x={62} y={53} r={24} c={V} />
      <Person x={62} y={56} c="#fff" s={0.9} />
      <Ln x={100} y={40} w={84} h={11} c={T} />
      <Ln x={100} y={60} w={50} />
      <Dot x={244} y={53} r={9} c={GOLD} />
      <Ln x={258} y={49} w={28} h={9} c={GOLD} />
      {[GOLD, G, B, '#ef6fae', V, L].map((c, i) => (
        <g key={c} transform={`translate(${44 + i * 46.5} 128)`}>
          <path d="M0-21l18 10v22L0 21l-18-10v-22z" fill={c} opacity={i === 5 ? 1 : 0.3} />
          <path d="M0-14l12 7V7L0 14-12 7V-7z" fill={c} />
        </g>
      ))}
    </>
  ),
  // 夜城名片：城牆上的盾牌招牌與 QR Code
  '/card': (
    <>
      <path d="M40 24h222l18 18v114H58l-18-18z" fill="#17123f" stroke="#5fe9ff" strokeWidth={2.5} />
      <path d="M108 40l28 9v28c0 14-14 22-28 30-14-8-28-16-28-30V49z" fill="none" stroke="#ff5fae" strokeWidth={3} />
      <path d="M90 76l12-18 8 11 6-7 10 14z" fill="#fff" />
      <Ln x={72} y={120} w={72} h={11} c="#fff" />
      <Ln x={72} y={138} w={46} c={T} />
      <Box x={172} y={46} w={88} h={88} r={0} c="#fff" />
      {range(9).map((i) =>
        range(9).map((j) =>
          (i * 7 + j * 5 + i * j) % 3 === 0 ? <Box key={`${i}-${j}`} x={180 + i * 8} y={54 + j * 8} w={8} h={8} r={0} c="#0b0822" /> : null,
        ),
      )}
    </>
  ),
  // 我的報名：票券
  '/my': (
    <g transform="rotate(-5 160 90)">
      <path d="M52 40h216a8 8 0 0 1 8 8v26a16 16 0 0 0 0 32v26a8 8 0 0 1-8 8H52a8 8 0 0 1-8-8v-26a16 16 0 0 0 0-32V48a8 8 0 0 1 8-8z" fill="#2b2559" />
      <path d="M196 48v84" stroke="#0e0f19" strokeWidth={3} strokeDasharray="6 7" />
      <Ln x={72} y={60} w={92} h={12} c="#fff" />
      <Ln x={72} y={84} w={66} c={T} />
      <Ln x={72} y={98} w={80} c={T} />
      <Box x={72} y={114} w={48} h={14} r={7} c={G} />
      <Box x={210} y={66} w={48} h={48} r={4} c="#fff" />
      {[
        [214, 70],
        [242, 70],
        [214, 98],
      ].map(([x, y]) => (
        <g key={`${x}${y}`}>
          <rect x={x} y={y} width={12} height={12} fill="#0e0f19" />
          <rect x={x + 3} y={y + 3} width={6} height={6} fill="#fff" />
        </g>
      ))}
      <path d="M230 72h6v6h-6zM230 84h8v5h-8zM242 88h6v6h-6zM250 96h5v8h-5zM232 98h6v6h-6zM240 104h8v6h-8zM216 88h8v4h-8z" fill="#0e0f19" />
    </g>
  ),
  // 公開官網：瀏覽器裡的城堡首頁
  '/site': (
    <>
      <Box x={28} y={16} w={264} h={164} r={9} c="#17142f" />
      <path d="M28 25a9 9 0 0 1 9-9h246a9 9 0 0 1 9 9v11H28z" fill={L} />
      {[R, Y, G].map((c, i) => (
        <Dot key={c} x={41 + i * 11} y={26} r={3.5} c={c} />
      ))}
      <path d="M124 102V62h10v8h9v-8h10v8h14v-8h10v8h9v-8h10v40z" fill={V} />
      <path d="M150 102V90a10 10 0 0 1 20 0v12z" fill="#17142f" />
      <circle cx={222} cy={60} r={9} fill="#ffe9b0" />
      <Ln x={122} y={112} w={76} h={9} c="#fff" />
      <Box x={138} y={128} w={44} h={14} r={7} c={V} />
      {range(3).map((i) => (
        <Box key={i} x={44 + i * 80} y={154} w={72} h={26} c="#2a2550" />
      ))}
    </>
  ),
  // 開發日誌：版本標籤
  '/changelog': (
    <>
      {[V, L, L].map((c, i) => (
        <g key={i}>
          <Box x={20} y={18 + i * 54} w={52} h={20} r={10} c={c} />
          <Ln x={32} y={25 + i * 54} w={28} c={i ? T : '#fff'} />
          <Box x={84} y={18 + i * 54} w={216} h={46} />
          {range(2).map((j) => (
            <g key={j}>
              <Box x={96} y={27 + i * 54 + j * 16} w={24} h={11} r={5.5} c={[G, B, Y][(i + j) % 3]} />
              <Ln x={128} y={29.5 + i * 54 + j * 16} w={[130, 96, 112, 140, 88, 120][i * 2 + j]} c={j ? D : T} />
            </g>
          ))}
        </g>
      ))}
    </>
  ),
  // 報名報到：手機掃碼
  reg: (
    <>
      <Box x={112} y={10} w={96} h={180} r={12} c={L} />
      <Box x={118} y={18} w={84} h={170} r={7} c="#17142f" />
      <Box x={138} y={56} w={44} h={44} r={3} c="#fff" />
      <path d="M142 60h12v12h-12zM166 60h12v12h-12zM142 84h12v12h-12zM160 78h6v6h-6zM168 84h10v5h-10zM160 90h6v6h-6z" fill="#0e0f19" />
      <path d="M128 62V46h16M176 46h16v16M192 94v16h-16M144 110h-16V94" fill="none" stroke={G} strokeWidth={4} strokeLinecap="round" />
      <Box x={128} y={126} w={64} h={22} r={11} c={G} />
      <Tick x={160} y={137} />
      {[36, 84].map((x, i) => (
        <Person key={x} x={x - 4} y={112} c={[V, B][i]} s={1.1} />
      ))}
      {[244, 288].map((x, i) => (
        <Person key={x} x={x} y={112} c={[Y, L][i]} s={1.1} />
      ))}
    </>
  ),
  // 活動日誌：照片與文字
  posts: (
    <>
      <g transform="rotate(-5 86 86)">
        <Box x={30} y={28} w={112} h={112} r={4} c="#f1eefb" />
        <rect x={38} y={36} width={96} height={76} fill="#2b4a7a" />
        <circle cx={112} cy={56} r={9} fill="#ffe9b0" />
        <path d="M38 112V92l28-26 22 22 14-12 32 28v8z" fill={G} />
      </g>
      <Ln x={168} y={38} w={104} h={11} c={T} />
      {[122, 110, 126, 92, 118, 64].map((w, i) => (
        <Ln key={w} x={168} y={62 + i * 15} w={w} />
      ))}
    </>
  ),
  // 邀請名單：信封與狀態
  invite: (
    <>
      <Box x={34} y={52} w={108} h={78} c={V} r={9} />
      <path d="M38 60l50 38 50-38" fill="none" stroke="#fff" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
      {[G, G, Y].map((c, i) => (
        <g key={i}>
          <Box x={164} y={38 + i * 40} w={126} h={32} />
          <Dot x={182} y={54 + i * 40} r={9} c={L} />
          <Ln x={198} y={51 + i * 40} w={46} c={T} />
          <Box x={254} y={48 + i * 40} w={28} h={12} r={6} c={c} />
        </g>
      ))}
    </>
  ),
  // 座位安排：桌子、椅子與桌長
  seats: (
    <>
      {[
        [84, 90],
        [236, 90],
      ].map(([cx, cy], t) => (
        <g key={t}>
          <Dot x={cx} y={cy} r={36} />
          <Ln x={cx - 16} y={cy - 3} w={32} c={T} />
          {range(8).map((i) => (
            <Dot
              key={i}
              x={cx + Math.cos((i * Math.PI) / 4) * 56}
              y={cy + Math.sin((i * Math.PI) / 4) * 56}
              r={12}
              c={i === 6 ? GOLD : t === 1 && i % 3 === 1 ? P : V}
            />
          ))}
        </g>
      ))}
    </>
  ),
  // 點餐：菜單、數量與合計
  meals: (
    <>
      {range(3).map((i) => (
        <g key={i}>
          <Box x={24} y={18 + i * 40} w={172} h={32} />
          <Ln x={38} y={26 + i * 40} w={[70, 52, 84][i]} c={T} />
          <Ln x={38} y={38 + i * 40} w={34} />
          <Dot x={148} y={34 + i * 40} r={9} />
          <Dot x={178} y={34 + i * 40} r={9} c={V} />
        </g>
      ))}
      <Box x={24} y={142} w={172} h={24} c={V} />
      <Ln x={82} y={151} w={56} c="#fff" />
      <Dot x={252} y={90} r={46} c={P} />
      <Dot x={252} y={90} r={32} />
      <path d="M232 108l38-38" stroke={T} strokeWidth={3} strokeLinecap="round" />
      <Dot x={241} y={99} r={8} c={Y} />
      <Dot x={252} y={88} r={8} c={R} />
      <Dot x={263} y={77} r={8} c={G} />
    </>
  ),
  // 抽獎：禮物與彩帶
  draw: (
    <>
      <path d="M160 180L60 0h200z" fill={V} opacity={0.16} />
      <Box x={116} y={88} w={88} h={68} c={R} />
      <Box x={108} y={70} w={104} h={24} r={5} c="#ff938b" />
      <path d="M153 70h14v86h-14z" fill={GOLD} />
      <path d="M160 70c-34 2-38-32-14-28c10 2 14 16 14 28c0-12 4-26 14-28c24-4 20 30-14 28z" fill="none" stroke={GOLD} strokeWidth={7} strokeLinejoin="round" />
      {range(18).map((i) => (
        <rect
          key={i}
          x={18 + ((i * 53) % 284)}
          y={14 + ((i * 31) % 120)}
          width={9}
          height={5}
          rx={1}
          fill={[GOLD, G, B, '#ef6fae'][i % 4]}
          transform={`rotate(${i * 40} ${22 + ((i * 53) % 284)} ${16 + ((i * 31) % 120)})`}
          opacity={((i * 53) % 284) > 84 && ((i * 53) % 284) < 200 ? 0 : 1}
        />
      ))}
    </>
  ),
  // Game Jam：倒數大螢幕
  jam: (
    <>
      <Box x={24} y={24} w={272} h={92} r={10} c="#17142f" />
      <text x={160} y={89} fontSize={52} fill="#fff" textAnchor="middle" letterSpacing={2}>
        48:00
      </text>
      <Ln x={24} y={128} w={272} h={8} c={L} />
      <Ln x={24} y={128} w={176} h={8} c={V} />
      {[V, G, Y, R].map((c, i) => (
        <g key={c}>
          <Box x={24 + i * 70} y={148} w={62} h={32} />
          <Dot x={38 + i * 70} y={164} r={6} c={c} />
          <Ln x={50 + i * 70} y={161} w={28} c={T} />
        </g>
      ))}
    </>
  ),
  // 結算報告：圓環與長條
  report: (
    <>
      <Box x={20} y={18} w={132} h={144} />
      <circle cx={86} cy={90} r={40} fill="none" stroke={L} strokeWidth={17} />
      <circle cx={86} cy={90} r={40} fill="none" stroke={G} strokeWidth={17} strokeDasharray="181 252" transform="rotate(-90 86 90)" />
      <circle cx={86} cy={90} r={40} fill="none" stroke={Y} strokeWidth={17} strokeDasharray="40 252" transform="rotate(169 86 90)" />
      <Box x={160} y={18} w={140} h={144} />
      <Ln x={174} y={33} w={62} h={9} c={T} />
      {[104, 78, 90, 48].map((w, i) => (
        <g key={w}>
          <Ln x={174} y={60 + i * 24} w={112} h={10} c={L} />
          <Ln x={174} y={60 + i * 24} w={w} h={10} c={i ? '#5b4fc0' : V} />
        </g>
      ))}
    </>
  ),
}

/** 沒畫縮圖的功能先用大圖示代替 */
export default function FeatureThumb({ id, icon: Icon }: { id: string; icon: LucideIcon }) {
  const art = thumbs[id]
  if (!art) {
    return (
      <span className="thumb thumb-blank" aria-hidden>
        <Icon size={44} strokeWidth={1.5} />
      </span>
    )
  }
  return (
    <svg className="thumb" viewBox="0 0 320 180" aria-hidden>
      {art}
    </svg>
  )
}
