import type { ReactNode } from 'react'
import styles from './ActionButton.module.css'

export function ActionButton({
  onClick,
  disabled,
  variant,
  children,
}: {
  onClick: () => void
  disabled?: boolean
  variant: 'refresh' | 'apply'
  children: ReactNode
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`${styles.button} ${variant === 'apply' ? styles.apply : styles.refresh}`}
    >
      {children}
    </button>
  )
}
