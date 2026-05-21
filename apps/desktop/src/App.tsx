import React from 'react';
import { Titlebar } from './components/shell/Titlebar';
import { Sidebar } from './components/shell/Sidebar';
import { StatusBar } from './components/shell/StatusBar';
import { RecordingScreen } from './components/recording/RecordingScreen';
import { TranscriptScreen } from './components/transcript/TranscriptScreen';
import { SummaryScreen } from './components/summary/SummaryScreen';
import { SettingsScreen } from './components/settings/SettingsScreen';
import { AdvancedScreen } from './components/settings/AdvancedScreen';
import { useRouteStore, Route } from './store/routeStore';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';

const Placeholder: React.FC<{ name: string }> = ({ name }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      height: '100%',
      color: 'var(--text-secondary)',
      fontSize: 13,
    }}
  >
    {name} screen — pending later P-UI-0X
  </div>
);

const renderScreen = (route: Route): React.ReactNode => {
  switch (route) {
    case 'recording':
      return <RecordingScreen />;
    case 'transcript':
      return <TranscriptScreen />;
    case 'summary':
      return <SummaryScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'advanced':
      return <AdvancedScreen />;
  }
};

export const App: React.FC = () => {
  const route = useRouteStore((s) => s.route);
  useKeyboardShortcuts();
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateRows: '40px 1fr 30px',
        gridTemplateColumns: '56px 1fr',
        gridTemplateAreas: `
          "titlebar  titlebar"
          "sidebar   main"
          "statusbar statusbar"
        `,
        height: '100vh',
        background: 'var(--bg-base)',
      }}
    >
      <Titlebar />
      <Sidebar />
      <main
        style={{
          gridArea: 'main',
          overflow: 'hidden',
          background: 'var(--bg-surface)',
        }}
      >
        {renderScreen(route)}
      </main>
      <StatusBar />
    </div>
  );
};
