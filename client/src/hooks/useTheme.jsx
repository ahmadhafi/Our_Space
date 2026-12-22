import { createContext, useContext, useState, useCallback } from 'react';
import { apiPut } from './useApi';

const ThemeContext = createContext(null);

const PRESETS = {
  sakura: { accent: '#f472b6', bg: '#09090b', label: 'Warm Rose', dark: true },
  lavender: { accent: '#a78bfa', bg: '#09090b', label: 'Soft Lavender', dark: true },
  mint: { accent: '#34d399', bg: '#09090b', label: 'Emerald Mint', dark: true },
  twilight: { accent: '#818cf8', bg: '#0b1020', label: 'Midnight Indigo', dark: true },
  cute: { accent: '#fbbf24', bg: '#09090b', label: 'Champagne Gold', dark: true }
};

function hexToRgb(hex) {
  const clean = (hex || '#f472b6').replace('#', '');
  if (clean.length !== 6) return { r: 244, g: 114, b: 182 };
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16)
  };
}

function applyThemeVars(accent, bg) {
  const root = document.documentElement;
  const { r, g, b } = hexToRgb(accent);
  root.style.setProperty('--color-accent', accent || '#f472b6');
  root.style.setProperty('--color-accent-light', `rgba(${r}, ${g}, ${b}, 0.14)`);
  root.style.setProperty('--color-accent-border', `rgba(${r}, ${g}, ${b}, 0.35)`);
  // Always keep dark zinc canvas for crisp contrast unless user picked twilight
  const safeBg = bg && (bg.toLowerCase() === '#0b1020' || bg.toLowerCase() === '#09090b' || bg.toLowerCase() === '#1e1b4b')
    ? bg
    : '#09090b';
  root.style.setProperty('--color-bg', safeBg);
  root.setAttribute('data-dark-theme', 'true');
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState({
    preset: 'sakura',
    accent: '#f472b6',
    bg: '#09090b'
  });

  const applyTheme = useCallback((preset, accent, bg) => {
    setThemeState({ preset, accent, bg });
    applyThemeVars(accent, bg);
    document.documentElement.setAttribute('data-theme', preset);
  }, []);

  const initTheme = useCallback((user) => {
    if (!user) return;
    const preset = user.theme_preset || 'sakura';
    const fallbackPreset = PRESETS[preset] || PRESETS.sakura;
    const accent = user.accent_color || fallbackPreset.accent;
    const bg = user.bg_color || fallbackPreset.bg;
    applyTheme(preset, accent, bg);
  }, [applyTheme]);

  const setTheme = useCallback(async (preset, accent, bg) => {
    applyTheme(preset, accent, bg);
    try {
      await apiPut('/api/profile/theme', {
        theme_preset: preset,
        accent_color: accent,
        bg_color: bg
      });
    } catch (err) {
      console.error('Failed to save theme:', err);
    }
  }, [applyTheme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, initTheme, PRESETS }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return context;
}
