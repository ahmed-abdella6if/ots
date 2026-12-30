// Orders sizes the way a shopper expects (S, M, L, XL, 2XL… or 30, 32, 34…)
// instead of the order they were typed into the admin.

// Returns [group, value]; lower comes first. Stray characters in a name (an
// Arabic diacritic typed by mistake, spaces) are ignored.
function sizeRank(name) {
  const text = String(name || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')

  // Letter sizes: S, M, L with any number of X ("XXL", "2XL", "3XL"…)
  const letter = text.match(/^(\d*)(X*)([SML])$/)
  if (letter) {
    const [, digits, xs, base] = letter
    const extra = digits ? Number(digits) : xs.length
    if (base === 'M') return [0, 0]
    return [0, base === 'S' ? -(extra + 1) : extra + 1]
  }

  // Numbers and age ranges: "30", "3-4"
  const number = text.match(/^\d+/)
  if (number) return [1, Number(number[0])]

  return [2, 0] // anything else keeps the admin's order, after the rest
}

/** A new array of { name, ... } sizes in shopping order (stable for ties). */
export function sortSizes(sizes) {
  return [...(sizes || [])].sort((a, b) => {
    const [groupA, valueA] = sizeRank(a.name)
    const [groupB, valueB] = sizeRank(b.name)
    return groupA - groupB || valueA - valueB
  })
}
