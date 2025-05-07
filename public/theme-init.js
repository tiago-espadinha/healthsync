// Applies the stored theme before first paint. Keep the key in step with ng/app/shell/theme.ts.
// A file of its own, so the content security policy needs no inline script.
try {
  const theme = localStorage.getItem('healthsync_color_scheme');
  if (theme === 'light' || theme === 'dark') document.documentElement.style.colorScheme = theme;
} catch {
  // Storage is blocked, so follow the device.
}
