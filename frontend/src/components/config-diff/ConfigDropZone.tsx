import { useRef, useState, type DragEvent } from 'react'
import { Button, Chip, IconButton } from '@mui/material'
import UploadFileIcon from '@mui/icons-material/UploadFile'
import DescriptionIcon from '@mui/icons-material/Description'
import BoltIcon from '@mui/icons-material/Bolt'
import CloseIcon from '@mui/icons-material/Close'
import { useTranslation } from 'react-i18next'
import { configLabel, parseConfigFile, type LoadedConfig } from '../../lib/configDiff'
import styles from './ConfigDropZone.module.css'

export interface ConfigDropZoneProps {
  /** Title shown above the zone, e.g. "Configuration A". */
  title: string
  /** Currently loaded config for this side, or null when empty. */
  config: LoadedConfig | null
  onLoad: (config: LoadedConfig) => void
  onClear: () => void
  /** Report a load/parse failure so the page can surface it (e.g. via a toast). */
  onError: (message: string) => void
  /** Load the live editor parameters into this side. */
  onUseCurrent: () => void
  /** Number of live parameters available, used to enable the "use current" action. */
  currentCount: number
  /** True when the other zone already holds the live parameters. */
  currentUsedElsewhere: boolean
}

export function ConfigDropZone({
  title,
  config,
  onLoad,
  onClear,
  onError,
  onUseCurrent,
  currentCount,
  currentUsedElsewhere,
}: ConfigDropZoneProps) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const readFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const { config: parsed, errorKey } = parseConfigFile(
        (e.target?.result as string) ?? '',
        file.name,
      )
      if (parsed) onLoad(parsed)
      else if (errorKey) onError(t(errorKey))
    }
    reader.onerror = () => onError(t('configDiff.errors.parseFailed'))
    reader.readAsText(file)
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file) readFile(file)
  }

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    if (!dragging) setDragging(true)
  }

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(false)
  }

  return (
    <div className={styles.root}>
      <p className={styles.title}>{title}</p>

      {config ? (
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            {config.source === 'current' ? (
              <BoltIcon className={styles.cardIcon} />
            ) : (
              <DescriptionIcon className={styles.cardIcon} />
            )}
            <div className={styles.cardInfo}>
              <p className={styles.label}>{configLabel(config, t)}</p>
              <span className={styles.source}>
                {config.source === 'current'
                  ? t('configDiff.zone.currentSource')
                  : t('configDiff.zone.fileSource')}
              </span>
            </div>
            <IconButton
              size="small"
              onClick={onClear}
              aria-label={t('configDiff.zone.clear')}
              title={t('configDiff.zone.clear')}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </div>

          <div className={styles.chips}>
            <Chip
              size="small"
              label={t('configDiff.zone.paramCount', {
                count: Object.keys(config.parameters).length,
              })}
            />
            {config.timestamp && (
              <Chip
                size="small"
                variant="outlined"
                label={new Date(config.timestamp).toLocaleString()}
              />
            )}
          </div>
        </div>
      ) : (
        <div
          className={`${styles.dropZone} ${dragging ? styles.dropZoneDragging : ''}`}
          onClick={() => inputRef.current?.click()}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              inputRef.current?.click()
            }
          }}
        >
          <UploadFileIcon className={styles.dropIcon} />
          <p className={styles.dropHint}>{t('configDiff.zone.dropHint')}</p>
          <Button
            variant="outlined"
            size="small"
            startIcon={<BoltIcon />}
            disabled={currentCount === 0 || currentUsedElsewhere}
            title={currentUsedElsewhere ? t('configDiff.zone.currentTaken') : undefined}
            onClick={(e) => {
              e.stopPropagation()
              onUseCurrent()
            }}
          >
            {t('configDiff.zone.useCurrent')}
          </Button>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) readFile(file)
          e.target.value = ''
        }}
      />
    </div>
  )
}
