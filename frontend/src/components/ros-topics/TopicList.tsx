import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import Box from '@mui/material/Box'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import ListItemIcon from '@mui/material/ListItemIcon'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'

export type TopicEntry = {
  rosPath: string
  rosType: string
  hasSchema: boolean
}

type TopicListProps = {
  topics: TopicEntry[]
  selected: Set<string>
  disabled: boolean
  onToggle: (rosPath: string) => void
}

export const TopicList = memo(function TopicList({
  topics,
  selected,
  disabled,
  onToggle,
}: TopicListProps) {
  const { t } = useTranslation()
  const selectedCount = selected.size

  return (
    <Paper sx={{ p: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
        <Typography variant="h6">{t('rosTopics.availableTopics')}</Typography>
        {selectedCount > 0 ? (
          <Chip
            label={t('rosTopics.selectedCount', { count: selectedCount })}
            size="small"
            color="primary"
            variant="filled"
          />
        ) : null}
      </Box>

      {disabled ? (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1, fontStyle: 'italic' }}>
          {t('rosTopics.connectToSubscribe')}
        </Typography>
      ) : null}

      <List dense disablePadding>
        {topics.map((topic) => (
          <ListItemButton
            key={topic.rosPath}
            dense
            disabled={disabled}
            onClick={() => onToggle(topic.rosPath)}
            sx={{ borderRadius: 1, mb: 0.5 }}
          >
            <ListItemIcon sx={{ minWidth: 36 }}>
              <Checkbox
                edge="start"
                checked={selected.has(topic.rosPath)}
                tabIndex={-1}
                disableRipple
                size="small"
                disabled={disabled}
              />
            </ListItemIcon>
            <ListItemText
              primary={topic.rosPath}
              secondary={topic.rosType}
              slotProps={{
                primary: {
                  sx: { fontFamily: 'monospace', fontSize: '0.8rem' },
                  noWrap: true,
                },
                secondary: {
                  sx: { fontSize: '0.7rem' },
                  noWrap: true,
                },
              }}
            />
            {!topic.hasSchema ? (
              <WarningAmberIcon
                color="warning"
                fontSize="small"
                titleAccess={t('rosTopics.noSchema')}
                sx={{ ml: 1, flexShrink: 0 }}
              />
            ) : null}
          </ListItemButton>
        ))}
      </List>

      <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
        {t('rosTopics.fsdsTopicsOnly')}
      </Typography>
    </Paper>
  )
})
