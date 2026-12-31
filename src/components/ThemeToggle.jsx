import { Icon } from './Icons';
import { setTheme, useTheme } from '../lib/theme';

// Day or night, kept on this device. The label names the theme a tap switches to.
export default function ThemeToggle() {
  const theme = useTheme(), other = theme === 'dark' ? 'light' : 'dark', name = other === 'light' ? 'Day' : 'Night';
  return (
    <button type="button" className="chip-button theme-toggle" aria-label={`${name} theme`} onClick={() => setTheme(other)}>
      <Icon name={other === 'light' ? 'sun' : 'moon'} size={16} /><span>{name}<i> theme</i></span>
    </button>
  );
}
