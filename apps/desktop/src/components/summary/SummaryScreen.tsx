import React from 'react';
import { KeywordChips } from './KeywordChips';
import { ClusterCard } from './ClusterCard';
import { FinalMinutesBox } from './FinalMinutesBox';
import { useSummaryStore } from '../../store/summaryStore';
import { useMeetingStore } from '../../store/meetingStore';

const SectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div
    style={{
      fontSize: 10,
      fontWeight: 500,
      letterSpacing: '0.06em',
      color: 'var(--text-secondary)',
      textTransform: 'uppercase',
      marginBottom: 8,
    }}
  >
    {children}
  </div>
);

export const SummaryScreen: React.FC = () => {
  const keywords = useSummaryStore((s) => s.keywords);
  const clusters = useSummaryStore((s) => s.clusters);
  const summary = useMeetingStore((s) => s.summary);

  const hasAny = keywords.length > 0 || clusters.length > 0 || summary.length > 0;

  if (!hasAny) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100%',
          color: 'var(--text-secondary)',
          fontSize: 13,
          padding: 32,
          textAlign: 'center',
        }}
      >
        No summary yet. Finish recording to generate keywords, topics, and minutes.
      </div>
    );
  }

  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: '24px 32px' }}>
      {keywords.length > 0 && (
        <section style={{ marginBottom: 24 }}>
          <SectionLabel>Keywords</SectionLabel>
          <KeywordChips keywords={keywords} />
        </section>
      )}

      {clusters.length > 0 && (
        <section style={{ marginBottom: 24 }}>
          <SectionLabel>Topics</SectionLabel>
          {clusters.map((c) => (
            <ClusterCard key={c.id} cluster={c} />
          ))}
        </section>
      )}

      {summary.length > 0 && (
        <section>
          <FinalMinutesBox text={summary} />
        </section>
      )}
    </div>
  );
};
