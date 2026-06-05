import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'
import {
  RELATIVE_TIME_REFRESH_MS,
  TOPIC_ARRAY_PREVIEW_MAX_ITEMS,
  TOPIC_STRING_PREVIEW_MAX_CHARS,
} from '../../constants'

export type TopicSampleData = {
  value: Record<string, unknown>
  receivedAtMs: number
}

type TopicValueCardProps = {
  rosPath: string
  rosType: string
  sample: TopicSampleData | null
  error: string | null
}

/**
 * Returns the current time, backed by `setInterval` so that time reads
 * never happen during render.  The first returned value is 0 (treated as
 * "not yet initialised") until the first interval fires.
 */
function useNow(): number {
  const [now, setNow] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), RELATIVE_TIME_REFRESH_MS)
    return () => clearInterval(id)
  }, [])
  return now
}

export function TopicValueCard({ rosPath, rosType, sample, error }: TopicValueCardProps) {
  const { t } = useTranslation()
  const now = useNow()

  const ageLabel =
    sample !== null && now !== 0
      ? t('rosTopics.updatedAgo', {
          age: Math.round((now - sample.receivedAtMs) / 100) / 10,
        })
      : null

  return (
    <Paper sx={{ p: 2, minWidth: 0 }}>
      {/* Header */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
        <Typography
          variant="subtitle2"
          noWrap
          sx={{ fontFamily: 'monospace', fontSize: '0.8rem' }}
          title={rosPath}
        >
          {rosPath}
        </Typography>
        {sample !== null && !error ? (
          <Box
            sx={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              backgroundColor: 'success.main',
              flexShrink: 0,
              ml: 1,
            }}
            title={t('rosTopics.live')}
          />
        ) : null}
      </Box>

      {/* ROS type + update time */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5, flexWrap: 'wrap' }}>
        <Chip label={rosType} size="small" variant="outlined" />
        {ageLabel !== null ? (
          <Typography variant="caption" color="text.secondary">
            {ageLabel}
          </Typography>
        ) : null}
      </Box>

      {/* Value area */}
      <Box>
        {error ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <WarningAmberIcon color="warning" fontSize="small" />
            <Typography variant="body2" color="warning.main">
              {error}
            </Typography>
          </Box>
        ) : sample === null ? (
          <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic' }}>
            {t('rosTopics.waitingForData')}
          </Typography>
        ) : (
          <ValueTree value={sample.value} depth={0} rosPath={rosPath} />
        )}
      </Box>
    </Paper>
  )
}

/** Unicode subscript digits: '0'→'₀', …, '9'→'₉'. */
const SUBSCRIPT_DIGITS = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'] as const
const SUBSCRIPT_X = 'ₓ' // U+2093

function toSubscript(n: number): string {
  return String(n)
    .split('')
    .map((ch) => SUBSCRIPT_DIGITS[Number(ch)] ?? ch)
    .join('')
}

/**
 * Returns `true` when `value` is a numeric array (plain or typed) where every
 * element is 0, the field is named `covariance`, and the length is a perfect
 * square (i.e. it's a square covariance matrix — the standard ROS convention).
 *
 * ROS `float64[36]` fixed-size arrays are deserialised by foxglove/rosmsg2 as
 * `Float64Array`; we must handle typed arrays in addition to plain `number[]`.
 */
function isAllZeroCovariance(
  label: string | undefined,
  value: unknown,
): value is number[] | Float64Array {
  if (label !== 'covariance') return false

  let len: number
  let everyZero: boolean

  if (Array.isArray(value)) {
    len = value.length
    if (len === 0) return false
    everyZero = value.every((v) => typeof v === 'number' && v === 0)
  } else if (value instanceof Float64Array) {
    len = value.length
    if (len === 0) return false
    everyZero = value.every((v) => v === 0)
  } else {
    return false
  }

  const dim = Math.sqrt(len)
  return Number.isInteger(dim) && everyZero
}

/**
 * Recursively renders a decoded ROS message value as an indented tree.
 */
function ValueTree({
  label,
  value,
  depth,
  rosPath,
}: {
  label?: string
  value: unknown
  depth: number
  rosPath?: string
}) {
  const paddingLeft = depth * 1.5

  if (value === null || value === undefined) {
    return (
      <Box sx={{ pl: paddingLeft }}>
        <Typography
          variant="body2"
          component="span"
          sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}
        >
          {label !== undefined ? `${label}: ` : ''}
        </Typography>
        <Typography
          variant="body2"
          component="span"
          color="text.secondary"
          sx={{ fontStyle: 'italic' }}
        >
          null
        </Typography>
      </Box>
    )
  }

  if (typeof value === 'boolean') {
    return (
      <Box sx={{ pl: paddingLeft }}>
        <Typography
          variant="body2"
          component="span"
          sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}
        >
          {label !== undefined ? `${label}: ` : ''}
        </Typography>
        <Chip
          label={value ? 'true' : 'false'}
          size="small"
          color={value ? 'success' : 'default'}
          variant="filled"
          sx={{ height: 18, fontSize: '0.7rem' }}
        />
      </Box>
    )
  }

  if (typeof value === 'number') {
    const formatted = Number.isInteger(value) ? String(value) : value.toFixed(6)
    return (
      <Box sx={{ pl: paddingLeft }}>
        <Typography
          variant="body2"
          component="span"
          sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}
        >
          {label !== undefined ? `${label}: ` : ''}
        </Typography>
        <Typography
          variant="body2"
          component="span"
          sx={{ fontFamily: 'monospace', fontSize: '0.75rem', color: 'primary.light' }}
        >
          {formatted}
        </Typography>
      </Box>
    )
  }

  if (typeof value === 'bigint') {
    return (
      <Box sx={{ pl: paddingLeft }}>
        <Typography
          variant="body2"
          component="span"
          sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}
        >
          {label !== undefined ? `${label}: ` : ''}
        </Typography>
        <Typography
          variant="body2"
          component="span"
          sx={{ fontFamily: 'monospace', fontSize: '0.75rem', color: 'primary.light' }}
        >
          {String(value)}n
        </Typography>
      </Box>
    )
  }

  if (typeof value === 'string') {
    return (
      <Box sx={{ pl: paddingLeft }}>
        <Typography
          variant="body2"
          component="span"
          sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}
        >
          {label !== undefined ? `${label}: ` : ''}
        </Typography>
        <Typography
          variant="body2"
          component="span"
          sx={{ fontFamily: 'monospace', fontSize: '0.75rem', color: 'success.light' }}
        >
          {`"${
            value.length > TOPIC_STRING_PREVIEW_MAX_CHARS
              ? value.slice(0, TOPIC_STRING_PREVIEW_MAX_CHARS) + '…'
              : value
          }"`}
        </Typography>
      </Box>
    )
  }

  if (value instanceof Uint8Array || value instanceof ArrayBuffer) {
    const bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : value
    return (
      <Box sx={{ pl: paddingLeft }}>
        <Typography
          variant="body2"
          component="span"
          sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}
        >
          {label !== undefined ? `${label}: ` : ''}
        </Typography>
        <Typography variant="body2" component="span" color="text.secondary">
          [ByteArray {bytes.length} bytes]
        </Typography>
      </Box>
    )
  }

  if (isAllZeroCovariance(label, value)) {
    const dim = Math.sqrt(value.length)
    return (
      <Box sx={{ pl: paddingLeft }}>
        <Typography
          variant="body2"
          component="span"
          sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}
        >
          {label !== undefined ? `${label}: ` : ''}
        </Typography>
        <Typography
          variant="body2"
          component="span"
          sx={{ fontFamily: 'monospace', fontSize: '0.75rem', color: 'primary.light' }}
        >
          0{toSubscript(dim)}
          {SUBSCRIPT_X}
          {toSubscript(dim)}
        </Typography>
      </Box>
    )
  }

  if (Array.isArray(value)) {
    const suppressExpansion =
      rosPath === '/fsds/prism/testing_only/track' && (label === 'track' || label === 'centerline')

    return (
      <Box sx={{ pl: paddingLeft }}>
        <Typography
          variant="body2"
          sx={{ fontFamily: 'monospace', fontSize: '0.75rem', color: 'text.secondary' }}
        >
          {label !== undefined ? `${label}: ` : ''}[{value.length} items]
        </Typography>
        {!suppressExpansion && (
          <>
            {value.slice(0, TOPIC_ARRAY_PREVIEW_MAX_ITEMS).map((item, index) => (
              <ValueTree
                key={index}
                label={`[${index}]`}
                value={item}
                depth={depth + 1}
                rosPath={rosPath}
              />
            ))}
            {value.length > TOPIC_ARRAY_PREVIEW_MAX_ITEMS ? (
              <Typography
                variant="body2"
                sx={{
                  pl: (depth + 1) * 1.5,
                  fontFamily: 'monospace',
                  fontSize: '0.75rem',
                  color: 'text.secondary',
                }}
              >
                … {value.length - TOPIC_ARRAY_PREVIEW_MAX_ITEMS} more items
              </Typography>
            ) : null}
          </>
        )}
      </Box>
    )
  }

  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
    if (entries.length === 0) {
      return (
        <Box sx={{ pl: paddingLeft }}>
          <Typography
            variant="body2"
            component="span"
            sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}
          >
            {label !== undefined ? `${label}: ` : ''}
          </Typography>
          <Typography variant="body2" component="span" color="text.secondary">
            {'{}'}
          </Typography>
        </Box>
      )
    }
    return (
      <Box sx={{ pl: paddingLeft }}>
        {label !== undefined ? (
          <Typography
            variant="body2"
            sx={{ fontFamily: 'monospace', fontSize: '0.75rem', color: 'grey.400' }}
          >
            {label}:
          </Typography>
        ) : null}
        {entries.map(([key, val]) => (
          <ValueTree key={key} label={key} value={val} depth={depth + 1} rosPath={rosPath} />
        ))}
      </Box>
    )
  }

  // Fallback for any other type
  return (
    <Box sx={{ pl: paddingLeft }}>
      <Typography
        variant="body2"
        component="span"
        sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}
      >
        {label !== undefined ? `${label}: ` : ''}
      </Typography>
      <Typography variant="body2" component="span" color="text.secondary">
        {String(value)}
      </Typography>
    </Box>
  )
}
