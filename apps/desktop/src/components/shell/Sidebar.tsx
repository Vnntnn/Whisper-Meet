import React from 'react';
import { useRouteStore, Route } from '../../store/routeStore';
import { Icon } from '../shared/Icon';

interface NavItem {
  route: Route;
  icon: string;
  label: string;
}

const navTop: NavItem[] = [
  { route: 'recording', icon: 'microphone', label: 'Recording' },
  { route: 'transcript', icon: 'file-text', label: 'Transcript' },
  { route: 'summary', icon: 'sparkles', label: 'Summary' },
];

const navBottom: NavItem[] = [
  { route: 'settings', icon: 'settings', label: 'Settings' },
];

export const Sidebar: React.FC = () => {
  const current = useRouteStore((s) => s.route);
  const navigate = useRouteStore((s) => s.navigate);
  const [hover, setHover] = React.useState<Route | null>(null);

  const renderItem = (item: NavItem) => {
    const active = current === item.route;
    const isHover = hover === item.route;
    let background = 'transparent';
    let color = 'var(--text-secondary)';
    if (active) {
      background = 'var(--accent-dim)';
      color = 'var(--accent)';
    } else if (isHover) {
      background = 'var(--bg-surface-2)';
      color = 'var(--text-primary)';
    }
    return (
      <button
        key={item.route}
        onClick={() => navigate(item.route)}
        onMouseEnter={() => setHover(item.route)}
        onMouseLeave={() => setHover(null)}
        aria-label={item.label}
        aria-current={active ? 'page' : undefined}
        style={{
          width: 36,
          height: 36,
          borderRadius: 8,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background,
          color,
          transition: 'background 0.15s, color 0.15s',
        }}
      >
        <Icon name={item.icon} size={18} />
      </button>
    );
  };

  return (
    <nav
      style={{
        gridArea: 'sidebar',
        width: 56,
        display: 'flex',
        flexDirection: 'column',
        padding: '16px 0',
        gap: 4,
        alignItems: 'center',
        background: 'var(--bg-base)',
        borderRight: '0.5px solid var(--border)',
      }}
    >
      {navTop.map(renderItem)}
      <div style={{ flex: 1 }} />
      {navBottom.map(renderItem)}
    </nav>
  );
};
