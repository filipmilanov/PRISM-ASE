import { useState, useRef, useEffect, useCallback } from 'react'
import Paper from '@mui/material/Paper'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'
import { MAX_SEGMENT_LABEL_DISPLAY_LENGTH } from './trackSegments'

interface SegmentListPanelProps {
  segmentNames: string[]
  hoveredSegmentIndex: number | null
  selectedSegmentIndex: number | null
  editingSegmentIndex: number | null
  onHoverEntry: (index: number | null) => void
  onSelectSegment: (index: number) => void
  onRenameSegment: (index: number, name: string) => void
  onStopEditing: () => void
}

/**
 * Left-side overlay panel listing segment names.
 * Hovering a segment in the 3D view highlights its entry here.
 * Click an entry or the segment in 3D to edit its name inline.
 */
export function SegmentListPanel({
  segmentNames,
  hoveredSegmentIndex,
  selectedSegmentIndex,
  editingSegmentIndex,
  onHoverEntry,
  onSelectSegment,
  onRenameSegment,
  onStopEditing,
}: SegmentListPanelProps) {
  const { t } = useTranslation()
  return (
    <Paper
      sx={{
        position: 'absolute',
        left: 'var(--prism-overlay-panel-gap)',
        top: 'var(--prism-overlay-panel-top)',
        width: 'var(--prism-segment-list-panel-width)',
        maxHeight: 'calc(100% - var(--prism-overlay-panel-top) - var(--prism-overlay-panel-gap))',
        overflowY: 'auto',
        zIndex: 'var(--prism-overlay-panel-z-index)',
        bgcolor: 'var(--prism-overlay-panel-bg)',
        backdropFilter: 'var(--prism-overlay-panel-backdrop-filter)',
        border: 'var(--prism-overlay-panel-border)',
        borderRadius: 1,
      }}
    >
      <Typography
        variant="caption"
        sx={{
          display: 'block',
          px: 2,
          pt: 1.5,
          pb: 0.5,
          color: 'grey.500',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          fontSize: '0.7rem',
        }}
      >
        {t('threeDVisualization.segments')}
      </Typography>
      <List dense disablePadding>
        {segmentNames.map((name, index) => (
          <SegmentListItem
            key={index}
            index={index}
            name={name}
            isHovered={hoveredSegmentIndex === index}
            isSelected={selectedSegmentIndex === index}
            isEditing={editingSegmentIndex === index}
            onHover={onHoverEntry}
            onSelect={onSelectSegment}
            onRename={onRenameSegment}
            onStopEditing={onStopEditing}
          />
        ))}
      </List>
    </Paper>
  )
}

function SegmentListItem({
  index,
  name,
  isHovered,
  isSelected,
  isEditing,
  onHover,
  onSelect,
  onRename,
  onStopEditing,
}: {
  index: number
  name: string
  isHovered: boolean
  isSelected: boolean
  isEditing: boolean
  onHover: (index: number | null) => void
  onSelect: (index: number) => void
  onRename: (index: number, name: string) => void
  onStopEditing: () => void
}) {
  const [editValue, setEditValue] = useState(name)
  const inputRef = useRef<HTMLInputElement>(null)

  // Focus the input when entering edit mode.
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [isEditing])

  // Keep editValue in sync if the name changes externally.
  useEffect(() => {
    setEditValue(name)
  }, [name])

  const commit = useCallback(() => {
    const trimmed = editValue.trim()
    if (trimmed && trimmed !== name) {
      onRename(index, trimmed)
    }
    onStopEditing()
  }, [editValue, name, index, onRename, onStopEditing])

  if (isEditing) {
    return (
      <TextField
        inputRef={inputRef}
        value={editValue}
        onChange={(e) => setEditValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') onStopEditing()
        }}
        onBlur={commit}
        size="small"
        variant="standard"
        sx={{
          mx: 1,
          my: 0.25,
          width: 'calc(100% - 16px)',
          '& .MuiInput-input': {
            color: '#ffffff',
            fontSize: '0.8rem',
            fontFamily: 'monospace',
            py: 0.25,
          },
          '& .MuiInput-underline:before': { borderBottomColor: 'rgba(255,255,255,0.2)' },
          '& .MuiInput-underline:hover:before': { borderBottomColor: 'rgba(255,255,255,0.4)' },
          '& .MuiInput-underline:after': { borderBottomColor: 'primary.main' },
        }}
      />
    )
  }

  return (
    <ListItemButton
      onClick={() => onSelect(index)}
      onMouseEnter={() => onHover(index)}
      onMouseLeave={() => onHover(null)}
      sx={{
        py: 0.25,
        px: 2,
        cursor: 'pointer',
        bgcolor: isSelected
          ? 'rgba(255,255,255,0.14)'
          : isHovered
            ? 'rgba(255,255,255,0.08)'
            : 'transparent',
        '&:hover': {
          bgcolor: 'rgba(255,255,255,0.12)',
        },
        borderLeft: isSelected ? '3px solid' : isHovered ? '3px solid' : '3px solid transparent',
        borderColor: isSelected ? 'primary.main' : isHovered ? 'primary.main' : 'transparent',
        transition: 'background-color 0.15s, border-color 0.15s',
      }}
    >
      <ListItemText
        primary={
          name.length > MAX_SEGMENT_LABEL_DISPLAY_LENGTH
            ? name.slice(0, MAX_SEGMENT_LABEL_DISPLAY_LENGTH) + '…'
            : name
        }
        slotProps={{
          primary: {
            sx: {
              fontSize: '0.8rem',
              fontFamily: 'monospace',
              color: isHovered ? '#ffffff' : 'grey.400',
            },
          },
        }}
      />
    </ListItemButton>
  )
}
