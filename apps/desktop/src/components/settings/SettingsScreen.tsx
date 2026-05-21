import React from 'react';
import { SettingRow } from './SettingRow';
import { Toggle } from './Toggle';
import { BadgeValue } from './BadgeValue';
import { Icon } from '../shared/Icon';
import { useSettingsStore, STT_LABELS, LLM_LABELS } from '../../store/settingsStore';
import { useRouteStore } from '../../store/routeStore';

const SectionHeader: React.FC<{ label: string; right?: React.ReactNode }> = ({ label, right }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      margin: '20px 0 8px',
    }}
  >
    <span
      style={{
        fontSize: 10,
        fontWeight: 500,
        letterSpacing: '0.06em',
        color: 'var(--text-secondary)',
        textTransform: 'uppercase',
      }}
    >
      {label}
    </span>
    {right}
  </div>
);

export const SettingsScreen: React.FC = () => {
  const s = useSettingsStore();
  const navigate = useRouteStore((r) => r.navigate);

  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: '8px 24px 24px' }}>
      <SectionHeader label="Language" />
      <SettingRow
        name="Primary language"
        description="Used for speech recognition and summaries"
        control={<BadgeValue>{s.language}</BadgeValue>}
      />
      <SettingRow
        name="Preserve English terms"
        description="Keep technical terms (deploy, API, server) in English"
        control={
          <Toggle
            on={s.preserveEnglishTerms}
            onChange={(v) => s.update({ preserveEnglishTerms: v })}
            label="Preserve English terms"
          />
        }
      />

      <SectionHeader label="Processing" />
      <SettingRow
        name="Chunk interval"
        description="Time between audio chunks sent to transcription"
        control={<BadgeValue>{s.chunkIntervalSec} s</BadgeValue>}
      />
      <SettingRow
        name="Noise suppression"
        description="RNNoise filter applied before transcription"
        control={
          <Toggle
            on={s.noiseSuppression}
            onChange={(v) => s.update({ noiseSuppression: v })}
            label="Noise suppression"
          />
        }
      />
      <SettingRow
        name="Auto-summarise"
        description="Generate summary when recording stops"
        control={
          <Toggle
            on={s.autoSummarise}
            onChange={(v) => s.update({ autoSummarise: v })}
            label="Auto-summarise"
          />
        }
      />

      <SectionHeader label="Storage" />
      <SettingRow
        name="Save raw audio"
        description="Keep original audio files after transcription (uses disk space)"
        control={
          <Toggle
            on={s.saveRawAudio}
            onChange={(v) => s.update({ saveRawAudio: v })}
            label="Save raw audio"
          />
        }
      />

      <SectionHeader
        label="Models"
        right={
          <button
            type="button"
            onClick={() => navigate('advanced')}
            style={{
              fontSize: 11,
              color: 'var(--accent)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '2px 4px',
              borderRadius: 4,
            }}
          >
            Advanced <Icon name="arrow-right" size={11} />
          </button>
        }
      />
      <SettingRow
        name="Speech-to-text"
        description="Auto-selected for your device"
        control={<BadgeValue>{STT_LABELS[s.sttModel]}</BadgeValue>}
      />
      <SettingRow
        name="Language model"
        description="Auto-selected for your device"
        control={<BadgeValue>{LLM_LABELS[s.llmModel]}</BadgeValue>}
      />
    </div>
  );
};
