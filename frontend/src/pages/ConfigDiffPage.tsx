import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParameterState } from '../context/ParameterStateContext'
import { buildCurrentConfig, type ConfigValue, type LoadedConfig } from '../lib/configDiff'
import { ConfigDropZone } from '../components/config-diff/ConfigDropZone'
import { ConfigDiffView } from '../components/config-diff/ConfigDiffView'
import { Toast } from '../components/alert/Toast'
import styles from '../components/config-diff/ConfigDiff.module.css'

export function ConfigDiffPage() {
  const { t } = useTranslation()
  const { paramStates } = useParameterState()

  const [configA, setConfigA] = useState<LoadedConfig | null>(null)
  const [configB, setConfigB] = useState<LoadedConfig | null>(null)
  const [errorToast, setErrorToast] = useState<string | null>(null)

  const currentValues = useMemo<Map<string, ConfigValue>>(() => {
    const map = new Map<string, ConfigValue>()
    for (const [name, state] of paramStates) map.set(name, state.value)
    return map
  }, [paramStates])

  const loadCurrentIntoA = useCallback(() => {
    setConfigA(buildCurrentConfig(currentValues))
    setConfigB((prev) => (prev?.source === 'current' ? null : prev))
  }, [currentValues])

  const loadCurrentIntoB = useCallback(() => {
    setConfigB(buildCurrentConfig(currentValues))
    setConfigA((prev) => (prev?.source === 'current' ? null : prev))
  }, [currentValues])

  return (
    <div className={styles.shell}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{t('configDiff.title')}</h1>
          <p className={styles.subtitle}>{t('configDiff.subtitle')}</p>
        </div>
      </div>

      <div className={styles.body}>
        <div className={styles.zones}>
          <ConfigDropZone
            title={t('configDiff.zone.titleA')}
            config={configA}
            onLoad={setConfigA}
            onClear={() => setConfigA(null)}
            onError={setErrorToast}
            onUseCurrent={loadCurrentIntoA}
            currentCount={currentValues.size}
            currentUsedElsewhere={configB?.source === 'current'}
          />
          <ConfigDropZone
            title={t('configDiff.zone.titleB')}
            config={configB}
            onLoad={setConfigB}
            onClear={() => setConfigB(null)}
            onError={setErrorToast}
            onUseCurrent={loadCurrentIntoB}
            currentCount={currentValues.size}
            currentUsedElsewhere={configA?.source === 'current'}
          />
        </div>

        <ConfigDiffView configA={configA} configB={configB} />
      </div>

      <Toast
        open={errorToast !== null}
        severity="error"
        message={errorToast ?? ''}
        onClose={() => setErrorToast(null)}
      />
    </div>
  )
}

export default ConfigDiffPage
