// Global test setup, applied to every test file (node and jsdom alike).
//
// - Registers @testing-library/jest-dom matchers (toBeInTheDocument, etc.).
// - Initializes the shared i18next singleton so components using
//   useTranslation() render real English strings instead of raw keys.
// - Unmounts React trees after each test to keep jsdom tests isolated.
import '@testing-library/jest-dom/vitest'
import './src/i18n'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

afterEach(() => {
  cleanup()
})
