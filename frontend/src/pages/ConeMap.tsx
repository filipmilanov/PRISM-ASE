import {useEffect, useMemo, useReducer, useState} from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Paper from '@mui/material/Paper'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import IconButton from '@mui/material/IconButton'
import Popover from '@mui/material/Popover'
import EditIcon from '@mui/icons-material/Edit'

import { useZenohConnection } from '../hooks/useZenohConnection'
import { zenohUrlFromLocation } from '../lib/zenohUrl'
import { apply, initialHistory, redo, undo } from './cone-map/editorReducer'
import type { EditorCommand, HistoryState } from './cone-map/editorReducer'
import type {ConeColor, ConeData} from './cone-map/types'
import { ConeMapScene } from './cone-map/ConeMapScene'
import { CONE_LABEL } from './cone-map/ConeModels'
import {useZenohCones} from "../hooks/useZenohCones.ts";

type HistoryAction = EditorCommand | { type: 'undo' } | { type: 'redo' }

function randomId() {
    return `manual:${crypto.randomUUID()}`
}

export default function ConeMap() {
    const routerUrl = useMemo(() => zenohUrlFromLocation(window.location), [])
    const connection = useZenohConnection(routerUrl)
    const liveCones = useZenohCones(connection.session ?? null)

    const [history, dispatch] = useReducer(
        (h: HistoryState, action: HistoryAction): HistoryState => {
            if (action.type === 'undo') return undo(h)
            if (action.type === 'redo') return redo(h)
            return apply(h, action)
        },
        undefined,
        initialHistory,
    )

    // Use liveCones as the base, rendered for each liveCones update
    useEffect(() => {
        if (liveCones.length > 0) {
            dispatch({ type: 'setFromLive', cones: liveCones })
        }
    }, [liveCones])

    const present = history.present

    const [moveSelectedEnabled, setMoveSelectedEnabled] = useReducer((v) => !v, false)
    const [editAnchorEl, setEditAnchorEl] = useState<HTMLElement | null>(null)
    const editOpen = Boolean(editAnchorEl)

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, height: 'calc(100vh - 88px)' }}>
            <Box>
                <Typography variant="h4" sx={{ color: 'text.primary', fontWeight: 600 }}>
                    Cone Map
                </Typography>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    Touch: One finger pan, two fingers rotate. Double-tap empty ground to add a cone.
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    Zenoh: {connection.status.toUpperCase()}
                </Typography>
            </Box>

            <Box sx={{ position: 'relative', flex: 1, minHeight: 0 }}>
                <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ position: 'absolute', inset: 0, minHeight: 0 }}>
                    <Paper sx={{ flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative' }}>
                        {/* Top-right edit button */}
                        <Box sx={{ position: 'absolute', top: 10, right: 10, zIndex: 10 }}>
                            <IconButton
                                size="small"
                                onClick={(e) => setEditAnchorEl(e.currentTarget)}
                                sx={{
                                    bgcolor: 'rgba(18, 18, 18, 0.75)',
                                    border: '1px solid',
                                    borderColor: 'divider',
                                    backdropFilter: 'blur(6px)',
                                    '&:hover': { bgcolor: 'rgba(18, 18, 18, 0.9)' },
                                }}
                                aria-label="Edit"
                            >
                                <EditIcon fontSize="small" />
                            </IconButton>
                        </Box>

                        <Box sx={{ width: '100%', height: '100%' }}>
                            <ConeMapScene
                                cones={present.cones}
                                selectedId={present.selectedId}
                                onSelect={(id) => dispatch({ type: 'select', id })}
                                onMove={(id, x, y) => {
                                    if (!moveSelectedEnabled) return
                                    if (present.selectedId !== id) return
                                    dispatch({ type: 'moveCone', id, x, y })
                                }}
                                onAddAt={(x, y) => {
                                    const cone: ConeData = {
                                        id: randomId(),
                                        x,
                                        y,
                                        color: present.activeColor,
                                        source: 'manual',
                                    }
                                    dispatch({ type: 'addCone', cone })
                                }}
                            />
                        </Box>
                    </Paper>
                </Stack>

                <Popover
                    open={editOpen}
                    anchorEl={editAnchorEl}
                    onClose={() => setEditAnchorEl(null)}
                    anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                    transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                    slotProps={{
                        paper: {
                            sx: {
                                width: { xs: 'calc(100vw - 24px)', sm: 360 },
                                maxWidth: 420,
                                p: 2,
                                bgcolor: 'rgba(18, 18, 18, 0.95)',
                                backdropFilter: 'blur(10px)',
                                border: '1px solid',
                                borderColor: 'divider',
                            },
                        },
                    }}
                >
                    <Stack spacing={2}>
                        <Typography variant="h6">Edit</Typography>

                        <Box>
                            <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>
                                Cone Type
                            </Typography>
                            <ToggleButtonGroup
                                exclusive
                                value={present.activeColor}
                                onChange={(_e, value: ConeColor | null) => {
                                    if (value !== null) dispatch({ type: 'setActiveColor', color: value })
                                }}
                                fullWidth
                                size="small"
                            >
                                {([1, 2, 3, 4] as ConeColor[]).map((c) => (
                                    <ToggleButton key={c} value={c}>
                                        {CONE_LABEL[c]}
                                    </ToggleButton>
                                ))}
                            </ToggleButtonGroup>
                        </Box>

                        <Stack direction="row" spacing={1}>
                            <Button variant="outlined" onClick={() => dispatch({ type: 'undo' })} disabled={history.past.length === 0} fullWidth>
                                Undo
                            </Button>
                            <Button variant="outlined" onClick={() => dispatch({ type: 'redo' })} disabled={history.future.length === 0} fullWidth>
                                Redo
                            </Button>
                        </Stack>

                        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                            <Button
                                variant={moveSelectedEnabled ? 'contained' : 'outlined'}
                                onClick={() => setMoveSelectedEnabled()}
                                disabled={!present.selectedId}
                            >
                                Move
                            </Button>
                            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                                {present.selectedId
                                    ? moveSelectedEnabled
                                        ? 'Tap the new position on the ground'
                                        : 'Enable click-to-place'
                                    : 'Select a cone first'}
                            </Typography>
                        </Stack>
                    </Stack>
                </Popover>
            </Box>
        </Box>
    )
}
