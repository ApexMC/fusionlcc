// Limitmas is the seasonal Christmas theme: the dark theme with decorations.
// Until LIMITMAS_ENDS_AT everyone starts on it, whatever theme they had picked
// before the season. Pages can be prerendered long before they are viewed, so the
// date is always checked in the visitor's browser, never on the server.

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

// Which season a visitor was last switched to Limitmas for. Holding the end date
// means a new season (a new LIMITMAS_ENDS_AT) switches everyone again.
const SWITCHED_KEY = "limitmas-switched-for"
const SEASON = String(LIMITMAS_ENDS_AT)

// Runs before next-themes reads its stored theme.
//
// In season, the first visit switches the visitor to Limitmas whatever theme they
// had stored, and keeps that theme for after the season. A theme they pick after
// that is left alone, so the theme menu still works.
//
// After the season, anyone still on Limitmas goes back to the theme they had, so
// nobody sees a flash of Limitmas. Visitors with no stored theme need this too:
// next-themes would otherwise give them its default, which is Limitmas.
export const limitmasThemeScript =
  `try{var s=localStorage,t=s.getItem("${THEME_STORAGE_KEY}");` +
  `if(Date.now()<${LIMITMAS_ENDS_AT}){` +
  `if(s.getItem("${SWITCHED_KEY}")!=="${SEASON}"){` +
  `if(t&&t!=="${LIMITMAS_THEME}")s.setItem("${PREVIOUS_THEME_KEY}",t);` +
  `s.setItem("${THEME_STORAGE_KEY}","${LIMITMAS_THEME}");` +
  `s.setItem("${SWITCHED_KEY}","${SEASON}")}` +
  `}else if(!t||t==="${LIMITMAS_THEME}")` +
  `s.setItem("${THEME_STORAGE_KEY}",s.getItem("${PREVIOUS_THEME_KEY}")||"${OFF_SEASON_THEME}")` +
  `}catch(e){}`
