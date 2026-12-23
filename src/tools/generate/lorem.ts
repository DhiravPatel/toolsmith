/** Lorem ipsum generator using the classic Latin vocabulary. Pure + unit tested. */
import { randomInt } from './random'

export const LOREM_START = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit'

export const LATIN = (
  'a ac accumsan ad adipiscing aenean aliquam aliquet amet ante aptent arcu at auctor augue bibendum blandit class commodo ' +
  'condimentum congue consectetur consequat conubia convallis cras cubilia curabitur curae cursus dapibus diam dictum dictumst ' +
  'dignissim dis dolor donec dui duis efficitur egestas eget eleifend elementum elit enim erat eros est et etiam eu euismod ' +
  'ex facilisi facilisis fames faucibus felis fermentum feugiat finibus fringilla fusce gravida habitant habitasse hac hendrerit ' +
  'himenaeos iaculis id imperdiet in inceptos integer interdum ipsum justo lacinia lacus laoreet lectus leo libero ligula litora ' +
  'lobortis lorem luctus maecenas magna magnis malesuada massa mattis mauris maximus metus mi molestie mollis montes morbi mus ' +
  'nam nascetur natoque nec neque netus nibh nisi nisl non nostra nulla nullam nunc odio orci ornare parturient pellentesque ' +
  'penatibus per pharetra phasellus placerat platea porta porttitor posuere potenti praesent pretium primis proin pulvinar purus ' +
  'quam quis quisque rhoncus ridiculus risus rutrum sagittis sapien scelerisque sed sem semper senectus sit sociosqu sodales ' +
  'sollicitudin suscipit suspendisse taciti tellus tempor tempus tincidunt torquent tortor tristique turpis ullamcorper ultrices ' +
  'ultricies urna ut varius vehicula vel velit venenatis vestibulum vitae vivamus viverra volutpat vulputate'
).split(' ')

export type LoremUnit = 'paragraphs' | 'sentences' | 'words' | 'list'
export type LoremFormat = 'text' | 'html' | 'markdown'

export interface LoremOptions {
  unit: LoremUnit
  count: number
  startWithLorem: boolean
  format: LoremFormat
}

type Rand = (n: number) => number

/** Integer in [min, max]. */
const between = (rand: Rand, min: number, max: number) => min + rand(max - min + 1)

function words(rand: Rand, n: number): string[] {
  const out: string[] = []
  for (let i = 0; i < n; i++) {
    let w = LATIN[rand(LATIN.length)]
    // Avoid the same word twice in a row.
    while (w === out[i - 1]) w = LATIN[rand(LATIN.length)]
    out.push(w)
  }
  return out
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** A sentence of 6–16 words with an occasional comma. */
export function sentence(rand: Rand = randomInt): string {
  const w = words(rand, between(rand, 6, 16))
  if (w.length > 8 && rand(3) > 0) {
    const at = between(rand, 3, w.length - 4)
    w[at] += ','
  }
  return `${capitalize(w.join(' '))}.`
}

export function paragraph(rand: Rand = randomInt): string {
  return Array.from({ length: between(rand, 4, 7) }, () => sentence(rand)).join(' ')
}

/** Replace the start of the first block with the classic opening. */
function withClassicStart(first: string, unit: LoremUnit): string {
  if (unit === 'words') {
    const parts = first.split(' ')
    const classic = LOREM_START.replace(',', '').toLowerCase().split(' ')
    const merged = classic.slice(0, parts.length).concat(parts.slice(classic.length))
    merged[0] = capitalize(merged[0])
    return merged.join(' ')
  }
  // Replace the first sentence.
  const rest = first.replace(/^[^.]*\.\s*/, '')
  return `${LOREM_START}.${rest ? ` ${rest}` : ''}`
}

/** Raw blocks (paragraphs, sentences, a word run, or list items) before formatting. */
export function loremBlocks(o: LoremOptions, rand: Rand = randomInt): string[] {
  const count = Math.max(1, Math.min(10_000, Math.floor(o.count) || 1))
  let blocks: string[]
  switch (o.unit) {
    case 'paragraphs':
      blocks = Array.from({ length: count }, () => paragraph(rand))
      break
    case 'sentences':
      blocks = Array.from({ length: count }, () => sentence(rand))
      break
    case 'words': {
      const w = words(rand, count)
      w[0] = capitalize(w[0])
      blocks = [w.join(' ')]
      break
    }
    case 'list':
      blocks = Array.from({ length: count }, () => {
        const w = words(rand, between(rand, 3, 8))
        return capitalize(w.join(' '))
      })
      break
  }
  if (o.startWithLorem) blocks[0] = withClassicStart(blocks[0], o.unit === 'list' ? 'words' : o.unit)
  return blocks
}

export function formatLorem(blocks: string[], o: LoremOptions): string {
  if (o.unit === 'list') {
    if (o.format === 'html') return `<ul>\n${blocks.map((b) => `  <li>${b}</li>`).join('\n')}\n</ul>`
    if (o.format === 'markdown') return blocks.map((b) => `- ${b}`).join('\n')
    return blocks.join('\n')
  }
  if (o.unit === 'sentences') {
    const text = blocks.join(' ')
    return o.format === 'html' ? `<p>${text}</p>` : text
  }
  if (o.format === 'html') return blocks.map((b) => `<p>${b}</p>`).join('\n')
  return blocks.join('\n\n')
}

export const generateLorem = (o: LoremOptions, rand: Rand = randomInt) => formatLorem(loremBlocks(o, rand), o)
