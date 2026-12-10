'use client'

import { useRef } from 'react'
import { useServerInsertedHTML } from 'next/navigation'
import {
  ThemeProvider as NextThemesProvider,
  type ThemeProviderProps,
} from 'next-themes'

const initialThemeScript = `(() => {
  let preference = 'light'
  try { preference = localStorage.getItem('theme') || preference } catch {}
  const dark = preference === 'dark' ||
    (preference === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  const theme = dark ? 'dark' : 'light'
  document.documentElement.classList.add(theme)
  document.documentElement.style.colorScheme = theme
})()`

export function ThemeProvider({ children, ...props }: ThemeProviderProps) {
  const inserted = useRef(false)
  useServerInsertedHTML(() => {
    if (inserted.current) return null
    inserted.current = true

    return <script id="koda-initial-theme" nonce={props.nonce} dangerouslySetInnerHTML={{ __html: initialThemeScript }} />
  })

  // Only the script emitted in the initial HTML should execute.
  return (
    <NextThemesProvider {...props} scriptProps={{ ...props.scriptProps, type: 'text/plain' }}>
      {children}
    </NextThemesProvider>
  )
}
