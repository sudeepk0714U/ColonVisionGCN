import React, { useLayoutEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'

const storageKey = 'colonxai.theme'

function initialTheme() {
  const current = document.documentElement.dataset.theme
  if (current) return current
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // Storage may be unavailable in private browsing.
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function useTheme() {
  const [theme, setTheme] = useState(initialTheme)
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]').content =
      theme === 'dark' ? '#191a1c' : '#faf9f5'
  }, [theme])

  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    try {
      localStorage.setItem(storageKey, next)
    } catch {
      // Keep the in-memory choice even when persistence is blocked.
    }
  }
  return { theme, toggle }
}

export default function ThemeToggle({ theme, toggle }) {
  const dark = theme === 'dark'
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode'
  return (
    <button
      className="theme-toggle"
      type="button"
      onClick={toggle}
      title={label}
      aria-label={label}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  )
}
