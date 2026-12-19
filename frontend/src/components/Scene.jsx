import { useId } from 'react'

function landscape() {
  let seed = 42
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const stars = Array.from({ length: 340 }, () => [
    random() * 1100,
    random() * 340,
    random() ** 4 + 0.3,
    random() * 0.8,
  ])
  const layers = ['#a361a1', '#774a99', '#49357e', '#30265e', '#151532'].map((fill, i) => {
    let d = 'M-500 700',
      trees = ''
    for (let x = -500; x <= 1110; x += 4) {
      const y =
        372 +
        38 * i +
        Math.max(0, 1 - Math.abs(x - 550) / (290 - i * 30)) * (123 + i * 11) +
        Math.sin(x / 46 + i) * 21 +
        Math.sin(x / 17) * 7 +
        random() * 9
      d += 'L' + x + ' ' + y
      if (i >= 2 && random() < 0.54) {
        const h = (((10 + random() ** 3 * 98) * (i - 1)) / 3) * Math.min(1, Math.abs(x - 550) / 200)
        for (let j = 0; j < 4; j++) {
          let w = h * (0.1 + j * 0.045)
          trees +=
            'M' + x + ' ' + (y - h + j * h * 0.21) + 'l' + w + ' ' + h * 0.46 + 'h-' + 2 * w + 'Z'
        }
      }
    }
    return { fill, d: d + 'V730H-500Z ' + trees }
  })
  return { stars, layers }
}
const { stars, layers } = landscape()
export default function Scene({ portrait = false }) {
  const id = useId()
  return (
    <svg
      aria-hidden="true"
      className="scene"
      viewBox={portrait ? '230 0 640 900' : '-270 252 1320 335'}
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor="#181641" />
          <stop offset=".55" stopColor="#332970" />
          <stop offset=".76" stopColor="#945fca" />
          <stop offset="1" stopColor="#ff9688" />
        </linearGradient>
        <radialGradient id={id + 'sun'}>
          <stop stopColor="#ffcd84" />
          <stop offset="1" stopColor="#ff9291" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + 'fog'} x2="0" y2="1">
          <stop stopColor="#141431" stopOpacity="0" />
          <stop offset="1" stopColor="#141431" />
        </linearGradient>
      </defs>
      <rect x="-900" y="-600" width="3000" height="2100" fill="#1c1946" />
      <rect x="-500" width="1600" height="500" fill={'url(#' + id + ')'} />
      <ellipse cx="550" cy="475" rx="320" ry="120" fill={'url(#' + id + 'sun)'} />
      {stars.map(([cx, cy, r, opacity], i) => (
        <circle key={i} {...{ cx, cy, r, opacity }} fill="white" />
      ))}
      <circle cx="550" cy="397" r="65" fill="#ffd797" opacity=".22" />
      <circle cx="550" cy="397" r="53" fill="#ffedc1" />
      {[365, 394, 407, 416, 431].map((y, i) => (
        <ellipse
          key={y}
          cx={i % 2 ? 480 : 790}
          cy={y}
          rx="142"
          ry="1.6"
          fill="#ffdbbd"
          opacity=".2"
        />
      ))}
      {[
        [390, 353],
        [415, 337],
        [430, 368],
        [665, 387],
        [683, 370],
      ].map(([x, y]) => (
        <path
          key={x}
          transform={'translate(' + x + ' ' + y + ')'}
          d="M-11 -3Q-4 -3 0 1Q4 -4 12 -5Q5 -3 0 5Z"
          fill="#342053"
        />
      ))}
      {layers.map((layer) => (
        <path key={layer.fill} {...layer} />
      ))}
      {portrait ? <rect y="480" width="1100" height="165" fill={'url(#' + id + 'fog)'} /> : null}
      {portrait && <rect y="644" width="1100" height="700" fill="#141431" />}
    </svg>
  )
}
