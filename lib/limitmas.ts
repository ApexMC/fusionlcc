// Limitmas is the seasonal Christmas theme: the dark theme with decorations.
// Until LIMITMAS_ENDS_AT it is the default for anyone who has not picked a theme.
// Pages can be prerendered long before they are viewed, so the date is always
// checked in the visitor's browser, never on the server.

export const THEME_STORAGE_KEY = "theme"
export const LIMITMAS_THEME = "limitmas"

// The site default once the season ends.
export const OFF_SEASON_THEME = "dark"

// The theme runs through January 5th and ends at midnight that night at the gym
// (Tell City is on Central Time).
export const LIMITMAS_ENDS_AT = Date.parse("2027-01-06T00:00:00-06:00")

// The theme a visitor had picked before switching to Limitmas.
const PREVIOUS_THEME_KEY = "theme-before-limitmas"

export function isLimitmasSeason() {
  return Date.now() < LIMITMAS_ENDS_AT
}

export function rememberThemeBeforeLimitmas(theme: string | undefined) {
  if (!theme || theme === LIMITMAS_THEME) return
  try {
    window.localStorage.setItem(PREVIOUS_THEME_KEY, theme)
  } catch {
    // Storage is blocked: the site default is used after the season instead.
  }
}

export function getThemeAfterLimitmas() {
  try {
    return window.localStorage.getItem(PREVIOUS_THEME_KEY) ?? OFF_SEASON_THEME
  } catch {
    return OFF_SEASON_THEME
  }
}

// Runs before next-themes reads its stored theme, so nobody who visits after the
// season sees a flash of Limitmas. Visitors with no stored theme need this too:
// next-themes would otherwise give them its default, which is Limitmas.
export const limitmasExpiryScript = `try{if(Date.now()>=${LIMITMAS_ENDS_AT}){var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(!t||t==="${LIMITMAS_THEME}")localStorage.setItem("${THEME_STORAGE_KEY}",localStorage.getItem("${PREVIOUS_THEME_KEY}")||"${OFF_SEASON_THEME}")}}catch(e){}`
