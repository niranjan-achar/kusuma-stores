'use client'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Line } from './model'
interface Bag {
  lines: Line[]
  saved: string[]
  change: (line: Line) => void
  toggle: (id: string) => void
  clear: () => void
}
export const useBag = create<Bag>()(
  persist(
    (set) => ({
      lines: [],
      saved: [],
      change: (l) =>
        set((s) => {
          const lines = s.lines.filter(
            (x) => x.id !== l.id || x.variant !== l.variant,
          )
          if (l.quantity > 0)
            lines.push({ ...l, quantity: Math.min(25, l.quantity) })
          return { lines }
        }),
      toggle: (id) =>
        set((s) => ({
          saved: s.saved.includes(id)
            ? s.saved.filter((x) => x !== id)
            : [...s.saved, id],
        })),
      clear: () => set({ lines: [] }),
    }),
    { name: 'kusuma-bag', skipHydration: true },
  ),
)
