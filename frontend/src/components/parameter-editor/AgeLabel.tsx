import { memo, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RELATIVE_TIME_REFRESH_MS } from '../../constants'

export const AgeLabel = memo(function AgeLabel({ updatedAt }: { updatedAt: number | null }) {
  const { t } = useTranslation()
  const [nowSec, setNowSec] = useState(() => Date.now() / 1000)

  useEffect(() => {
    const interval = setInterval(() => {
      setNowSec(Date.now() / 1000)
    }, RELATIVE_TIME_REFRESH_MS)
    return () => clearInterval(interval)
  }, [])

  if (updatedAt === null) return <>{t('parameterPanel.nullAge')}</>
  const age = Math.max(0, nowSec - updatedAt)
  if (age < 60) return <>{t('parameterPanel.secondsAgo', { age: age.toFixed(0) })}</>
  if (age < 3600) return <>{t('parameterPanel.minutesAgo', { age: (age / 60).toFixed(0) })}</>
  return <>{t('parameterPanel.hoursAgo', { age: (age / 3600).toFixed(1) })}</>
})
