// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '@/i18n'
import { LanguageSelector } from '@/components/language-selector/LanguageSelector'

describe('LanguageSelector', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('renders an EN and a DE button', () => {
    render(<LanguageSelector />)
    expect(screen.getByRole('button', { name: 'EN' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'DE' })).toBeInTheDocument()
  })

  it('marks the active language as the contained (selected) button', () => {
    render(<LanguageSelector />)
    expect(screen.getByRole('button', { name: 'EN' }).className).toMatch(/MuiButton-contained/)
    expect(screen.getByRole('button', { name: 'DE' }).className).toMatch(/MuiButton-outlined/)
  })

  it('switches the i18n language and the selected button when DE is clicked', async () => {
    const user = userEvent.setup()
    render(<LanguageSelector />)

    await user.click(screen.getByRole('button', { name: 'DE' }))

    await waitFor(() => expect(i18n.language).toBe('de'))
    expect(screen.getByRole('button', { name: 'DE' }).className).toMatch(/MuiButton-contained/)
    expect(screen.getByRole('button', { name: 'EN' }).className).toMatch(/MuiButton-outlined/)
  })
})
