import React from 'react';
import { WarningBanner } from './WarningBanner';
import { RadioOption } from './RadioOption';
import { SelectInput } from './SelectInput';
import { Icon } from '../shared/Icon';
import { useRouteStore } from '../../store/routeStore';
import {
  useSettingsStore,
  SttModel,
  LlmModel,
  Hardware,
  ContextWindow,
  Threads,
  HARDWARE_LABELS,
} from '../../store/settingsStore';

const SectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div
    style={{
      fontSize: 10,
      fontWeight: 500,
      letterSpacing: '0.06em',
      color: 'var(--text-secondary)',
      textTransform: 'uppercase',
      margin: '20px 0 8px',
    }}
  >
    {children}
  </div>
);

const sttOptions: Array<{
  value: SttModel;
  label: string;
  detail: string;
  recommended?: boolean;
}> = [
  { value: 'tiny', label: 'Whisper tiny', detail: '75 MB · fastest' },
  { value: 'base', label: 'Whisper base', detail: '145 MB · balanced', recommended: true },
  { value: 'small', label: 'Whisper small', detail: '488 MB · most accurate' },
];

const llmOptions: Array<{
  value: LlmModel;
  label: string;
  detail: string;
  recommended?: boolean;
}> = [
  { value: '0.5b', label: 'Qwen 0.5B', detail: '390 MB · low RAM' },
  { value: '1.5b', label: 'Qwen 1.5B', detail: '980 MB · balanced', recommended: true },
  { value: 'phi-3', label: 'Phi-3', detail: '2.3 GB · highest quality' },
];

const hardwareOptions = (Object.keys(HARDWARE_LABELS) as Hardware[]).map((v) => ({
  value: v,
  label: HARDWARE_LABELS[v],
}));

const contextOptions: Array<{ value: ContextWindow; label: string }> = [
  { value: 1024, label: '1024 tokens' },
  { value: 2048, label: '2048 tokens' },
  { value: 4096, label: '4096 tokens' },
  { value: 8192, label: '8192 tokens' },
];

const threadOptions: Array<{ value: Threads; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 1, label: '1 thread' },
  { value: 2, label: '2 threads' },
  { value: 4, label: '4 threads' },
  { value: 8, label: '8 threads' },
];

export const AdvancedScreen: React.FC = () => {
  const s = useSettingsStore();
  const navigate = useRouteStore((r) => r.navigate);

  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: '12px 24px 24px' }}>
      <button
        type="button"
        onClick={() => navigate('settings')}
        aria-label="Back to Preferences"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          fontSize: 12,
          color: 'var(--text-secondary)',
          padding: '4px 6px',
          marginLeft: -6,
          marginBottom: 12,
          borderRadius: 4,
        }}
      >
        <Icon name="arrow-left" size={12} />
        Back to Preferences
      </button>

      <WarningBanner>
        These settings affect performance and stability. Default values are auto-selected for your
        device.
      </WarningBanner>

      <SectionLabel>Speech-to-text model</SectionLabel>
      <div role="radiogroup" aria-label="Speech-to-text model">
        {sttOptions.map((opt) => (
          <RadioOption
            key={opt.value}
            selected={s.sttModel === opt.value}
            label={opt.label}
            detail={opt.detail}
            recommended={opt.recommended}
            onSelect={() => s.update({ sttModel: opt.value })}
          />
        ))}
      </div>

      <SectionLabel>Language model</SectionLabel>
      <div role="radiogroup" aria-label="Language model">
        {llmOptions.map((opt) => (
          <RadioOption
            key={opt.value}
            selected={s.llmModel === opt.value}
            label={opt.label}
            detail={opt.detail}
            recommended={opt.recommended}
            onSelect={() => s.update({ llmModel: opt.value })}
          />
        ))}
      </div>

      <SectionLabel>Hardware acceleration</SectionLabel>
      <SelectInput
        value={s.hardware}
        options={hardwareOptions}
        onChange={(v) => s.update({ hardware: v })}
        label="Hardware acceleration"
      />

      <SectionLabel>Context window</SectionLabel>
      <SelectInput
        value={s.contextWindow}
        options={contextOptions}
        onChange={(v) => s.update({ contextWindow: v })}
        label="Context window"
      />

      <SectionLabel>Threads</SectionLabel>
      <SelectInput
        value={s.threads}
        options={threadOptions}
        onChange={(v) => s.update({ threads: v })}
        label="Threads"
      />

      <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="button"
          onClick={() => s.resetAdvanced()}
          style={{
            fontSize: 12,
            color: 'var(--text-primary)',
            background: 'var(--bg-surface-2)',
            border: '0.5px solid var(--border-strong)',
            borderRadius: 8,
            padding: '8px 14px',
          }}
        >
          Reset to recommended
        </button>
      </div>
    </div>
  );
};
