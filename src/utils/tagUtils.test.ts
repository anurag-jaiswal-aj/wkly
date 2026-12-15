import { getTagContrastColor } from './tagUtils'

function assert(condition: unknown, message?: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message || 'condition is falsy'}`)
  }
}

assert.equal = function (actual: unknown, expected: unknown, message?: string) {
  if (actual !== expected) {
    throw new Error(`Assertion failed: expected ${String(expected)}, got ${String(actual)}. ${message || ''}`)
  }
}

console.log('Running Tag Contrast Utility tests...')

// Light backgrounds must return black text (#000000) for WCAG AA >= 4.5:1
assert.equal(getTagContrastColor('#FFFFFF'), '#000000', 'White background requires black text')
assert.equal(getTagContrastColor('#F59E0B'), '#000000', 'Amber/Yellow requires black text')
assert.equal(getTagContrastColor('#10B981'), '#000000', 'Light green requires black text')
assert.equal(getTagContrastColor('#14B8A6'), '#000000', 'Teal requires black text')
assert.equal(getTagContrastColor('#F97316'), '#000000', 'Orange requires black text')

// Dark backgrounds must return white text (#FFFFFF) for WCAG AA >= 4.5:1
assert.equal(getTagContrastColor('#000000'), '#FFFFFF', 'Black background requires white text')
assert.equal(getTagContrastColor('#1D4ED8'), '#FFFFFF', 'Dark blue (700) requires white text')
assert.equal(getTagContrastColor('#B91C1C'), '#FFFFFF', 'Dark red (700) requires white text')
assert.equal(getTagContrastColor('#047857'), '#FFFFFF', 'Dark emerald (700) requires white text')
assert.equal(getTagContrastColor('#6D28D9'), '#FFFFFF', 'Dark purple (700) requires white text')
assert.equal(getTagContrastColor('#4338CA'), '#FFFFFF', 'Dark indigo (700) requires white text')

// Fallback safety for null/empty/malformed
assert.equal(getTagContrastColor(''), '#FFFFFF', 'Empty string returns white fallback')
assert.equal(getTagContrastColor('invalid'), '#FFFFFF', 'Invalid hex returns white fallback')

console.log('All Tag Contrast Utility tests passed!')
