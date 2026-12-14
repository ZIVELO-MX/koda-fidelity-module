'use client'

import { useRef, useSyncExternalStore } from 'react'
import { useServerInsertedHTML } from 'next/navigation'
import { ThemeProvider as NextThemesProvider, useTheme, type ThemeProviderProps } from 'next-themes'

const initialThemeScript = `(() => {
  let preference = 'light'
  try { preference = localStorage.getItem('theme') || preference } catch {}
  const dark = preference === 'dark' ||
    (preference === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  const theme = dark ? 'dark' : 'light'
  document.documentElement.classList.add(theme)
  document.documentElement.style.colorScheme = theme
})()`

const subscribe = () => () => {}
const clientSnapshot = () => true
const serverSnapshot = () => false

export function useDashboardTheme() {
  const hydrated = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot)
  const { resolvedTheme, setTheme } = useTheme()
  const theme: 'dark' | 'light' = hydrated && resolvedTheme === 'dark' ? 'dark' : 'light'
  return { theme, setTheme }
}

export function ThemeProvider({ children, ...props }: ThemeProviderProps) {
  const inserted = useRef(false)
  useServerInsertedHTML(() => {
    if (inserted.current) return null
    inserted.current = true

    return <script id="koda-initial-theme" nonce={props.nonce} dangerouslySetInnerHTML={{ __html: initialThemeScript }} />
  })

  // The executable bootstrap belongs to the initial HTML, outside the client tree.
  return (
    <NextThemesProvider {...props} scriptProps={{ ...props.scriptProps, type: 'text/plain' }}>
      {children}
    </NextThemesProvider>
  )
}
