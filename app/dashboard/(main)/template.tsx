import type { ReactNode } from "react"
import styles from "./section-transition.module.css"

export default function DashboardTemplate({ children }: { children: ReactNode }) {
  return <div className={styles.section}>{children}</div>
}
