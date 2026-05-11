import type { ReactNode } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import { useTranslation } from 'react-i18next'

export interface OverrideRow {
  id: string
  label: string
  description?: string
  oldValue: ReactNode
  newValue: ReactNode
}

export interface OverrideListProps {
  rows: OverrideRow[]
  oldLabel?: string
  newLabel?: string
  emptyMessage?: string
}

export function OverrideList({ rows, oldLabel, newLabel, emptyMessage }: OverrideListProps) {
  const { t } = useTranslation()
  const resolvedOldLabel = oldLabel ?? t('overrideList.oldLabel')
  const resolvedNewLabel = newLabel ?? t('overrideList.newLabel')
  const resolvedEmptyMessage = emptyMessage ?? t('overrideList.empty')

  if (rows.length === 0) {
    return (
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {resolvedEmptyMessage}
      </Typography>
    )
  }

  return (
    <Stack spacing={1.5}>
      {rows.map((row) => (
        <Box
          key={row.id}
          sx={{
            p: 2,
            borderRadius: 2,
            bgcolor: 'action.hover',
            border: 1,
            borderColor: 'divider',
          }}
        >
          <Typography variant="subtitle2" sx={{ color: 'text.primary', mb: 0.5 }}>
            {row.label}
          </Typography>
          {row.description && (
            <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 1 }}>
              {row.description}
            </Typography>
          )}
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography
                variant="caption"
                sx={{
                  color: 'text.secondary',
                  textTransform: 'uppercase',
                  letterSpacing: 0.8,
                  display: 'block',
                }}
              >
                {resolvedOldLabel}
              </Typography>
              <Typography
                variant="body1"
                sx={{
                  color: 'text.secondary',
                  fontFamily: 'monospace',
                  wordBreak: 'break-all',
                }}
              >
                {row.oldValue}
              </Typography>
            </Box>
            <ArrowForwardIcon sx={{ color: 'text.secondary' }} fontSize="small" />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography
                variant="caption"
                sx={{
                  color: 'primary.main',
                  textTransform: 'uppercase',
                  letterSpacing: 0.8,
                  display: 'block',
                }}
              >
                {resolvedNewLabel}
              </Typography>
              <Typography
                variant="body1"
                sx={{
                  color: 'primary.main',
                  fontFamily: 'monospace',
                  fontWeight: 500,
                  wordBreak: 'break-all',
                }}
              >
                {row.newValue}
              </Typography>
            </Box>
          </Stack>
        </Box>
      ))}
    </Stack>
  )
}
