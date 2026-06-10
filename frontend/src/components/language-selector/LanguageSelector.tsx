import { useState, memo } from 'react'
import { Button, ButtonGroup } from '@mui/material'
import { useTranslation } from 'react-i18next'

const LANGUAGES = [
  { code: 'en', label: 'EN' },
  { code: 'de', label: 'DE' },
]

export const LanguageSelector = memo(function LanguageSelector() {
  const { i18n } = useTranslation()
  const [lang, setLang] = useState(() => i18n.language.split('-')[0])

  const handleChange = (code: string) => {
    setLang(code)
    i18n.changeLanguage(code)
  }

  return (
    <ButtonGroup size="small">
      {LANGUAGES.map(({ code, label }) => (
        <Button
          key={code}
          variant={lang === code ? 'contained' : 'outlined'}
          onClick={() => handleChange(code)}
        >
          {label}
        </Button>
      ))}
    </ButtonGroup>
  )
})
