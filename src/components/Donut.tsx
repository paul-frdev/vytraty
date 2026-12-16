export interface Slice { id: string; value: number; color: string; label: string }

/** Simple SVG donut. r = 15.915 gives a circumference of 100, so dash lengths are percentages. */
export function Donut({ slices, size = 150 }: { slices: Slice[]; size?: number }) {
  const total = slices.reduce((s, x) => s + x.value, 0)
  const pcts = slices.map((s) => (total > 0 ? (s.value / total) * 100 : 0))
  const offsets = pcts.map((_, i) => 25 - pcts.slice(0, i).reduce((a, b) => a + b, 0))
  const label = slices.map((s) => `${s.label} ${Math.round((s.value / total) * 100)}%`).join(', ')
  return (
    <svg width={size} height={size} viewBox="0 0 42 42" role="img" aria-label={`Розподіл за категоріями: ${label}`} className="donut flex-none animate-donut-in">
      <circle cx="21" cy="21" r="15.915" fill="none" stroke="var(--surface-2)" strokeWidth="7" />
      {total > 0 && slices.map((s, i) => (
        <circle key={s.id} cx="21" cy="21" r="15.915" fill="none" stroke={s.color} strokeWidth="7"
          style={{ strokeDasharray: `${pcts[i]} ${100 - pcts[i]}`, strokeDashoffset: offsets[i] }} />
      ))}
    </svg>
  )
}
