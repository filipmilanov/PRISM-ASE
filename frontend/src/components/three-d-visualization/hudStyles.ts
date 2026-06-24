/**
 * Shared MUI `sx` objects for HUD overlay elements in the 3D visualization.
 * These replace duplicated inline sx blocks across the camera buttons,
 * the mode toggle, the editor tools, and the optimizer trigger button.
 */

import type { SxProps, Theme } from '@mui/material'

/** Base sx for an IconButton used as a HUD overlay control. */
export const hudIconButtonSx: SxProps<Theme> = {
  bgcolor: 'rgba(30, 30, 30, 0.75)',
  color: 'grey.400',
  '&:hover': {
    bgcolor: 'rgba(50, 50, 50, 0.85)',
    color: 'primary.main',
  },
  '&.Mui-disabled': {
    bgcolor: 'rgba(30, 30, 30, 0.45)',
    color: 'grey.700',
  },
  transition: 'color 0.2s, background-color 0.2s',
}

/**
 * Container for the right-edge control column. Both the viewer's camera buttons
 * and the editor's tools render into this same slot (same position + size), so
 * switching modes swaps the column contents in place rather than shifting layout.
 */
export const hudControlColumnSx: SxProps<Theme> = {
  position: 'absolute',
  top: 'var(--prism-camera-toggle-hud-top)',
  right: 'var(--prism-overlay-panel-gap)',
  zIndex: 'var(--prism-overlay-panel-z-index)',
  display: 'flex',
  flexDirection: 'column',
  gap: 0.5,
}

/** Base sx for an overlay panel Paper (param panels, segment list). */
export const overlayPanelSx: SxProps<Theme> = {
  position: 'absolute',
  top: 'var(--prism-overlay-panel-top)',
  maxHeight: 'calc(100% - 24px)',
  overflow: 'auto',
  zIndex: 'var(--prism-overlay-panel-z-index)',
  bgcolor: 'var(--prism-overlay-panel-bg)',
  backdropFilter: 'var(--prism-overlay-panel-backdrop-filter)',
  border: 'var(--prism-overlay-panel-border)',
  borderRadius: 1,
}
