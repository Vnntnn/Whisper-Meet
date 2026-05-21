import React from 'react';

interface KeywordChipsProps {
  keywords: string[];
}

export const KeywordChips: React.FC<KeywordChipsProps> = ({ keywords }) => {
  if (keywords.length === 0) return null;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {keywords.map((kw, i) => (
        <span key={`${kw}-${i}`} className="kw-chip">
          {kw}
        </span>
      ))}
    </div>
  );
};
