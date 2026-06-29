import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParameterState } from '../../context/ParameterStateContext'
import { buildCurrentConfig, type ConfigValue, type LoadedConfig } from '../../lib/configDiff'
import { ConfigDropZone } from './ConfigDropZone'
import { ConfigDiffView } from './ConfigDiffView'
import { Toast } from '../alert/Toast'
import styles from './ConfigDiff.module.css'

/**
 * Self-contained "compare two parameter configurations" UI: two drop zones
 * plus the side-by-side diff. Holds its own slot/error state and reads the
 * live values from ParameterStateContext, so it can be dropped into any host
 * (a full page or a modal) without prop wiring.
 */
export function ConfigDiffPanel() {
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
    <div className={styles.panel}>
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

      <Toast
        open={errorToast !== null}
        severity="error"
        message={errorToast ?? ''}
        onClose={() => setErrorToast(null)}
      />
    </div>
  )
}

export default ConfigDiffPanel
