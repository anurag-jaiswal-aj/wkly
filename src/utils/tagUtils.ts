export const TAG_COLORS = [
  { name: 'Blue', value: '#1D4ED8' },
  { name: 'Red', value: '#B91C1C' },
  { name: 'Green', value: '#047857' },
  { name: 'Yellow', value: '#B45309' },
  { name: 'Purple', value: '#6D28D9' },
  { name: 'Pink', value: '#BE185D' },
  { name: 'Indigo', value: '#4338CA' },
  { name: 'Teal', value: '#0F766E' },
  { name: 'Orange', value: '#C2410C' },
  { name: 'Gray', value: '#4B5563' }
]

/**
 * Calculates WCAG-compliant high-contrast foreground color (#000000 or #FFFFFF)
 * for any given background hex color.
 */
export function getTagContrastColor(hexColor: string): string {
  if (!hexColor || typeof hexColor !== 'string') return '#FFFFFF'

  const hex = hexColor.replace('#', '').trim()
  if (hex.length !== 3 && hex.length !== 6) return '#FFFFFF'

  let r: number, g: number, b: number

  if (hex.length === 3) {
    r = parseInt(hex[0] + hex[0], 16) / 255
    g = parseInt(hex[1] + hex[1], 16) / 255
    b = parseInt(hex[2] + hex[2], 16) / 255
  } else {
    r = parseInt(hex.slice(0, 2), 16) / 255
    g = parseInt(hex.slice(2, 4), 16) / 255
    b = parseInt(hex.slice(4, 6), 16) / 255
  }

  if (isNaN(r) || isNaN(g) || isNaN(b)) return '#FFFFFF'

  // Convert sRGB to linear luminance
  const toLinear = (c: number) =>
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)

  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)

  // Contrast against White (lum 1.0): (1.0 + 0.05) / (lum + 0.05)
  // Contrast against Black (lum 0.0): (lum + 0.05) / 0.05
  // For luminance > 0.179, black text provides >= 4.5:1 contrast
  return lum > 0.179 ? '#000000' : '#FFFFFF'
}
