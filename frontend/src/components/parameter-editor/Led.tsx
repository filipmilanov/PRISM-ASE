import styles from './Led.module.css'

export function Led({ on, warn }: { on: boolean; warn?: boolean }) {
  const stateClass = !on ? '' : warn ? styles.warn : styles.on
  return <div className={`${styles.led} ${stateClass}`.trim()} />
}
