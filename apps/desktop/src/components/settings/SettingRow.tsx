import React from 'react';

interface SettingRowProps {
  name: string;
  description?: string;
  control: React.ReactNode;
}

export const SettingRow: React.FC<SettingRowProps> = ({ name, description, control }) => (
  <div className="setting-row">
    <div style={{ flex: 1, minWidth: 0 }}>
      <div className="setting-name">{name}</div>
      {description && <div className="setting-desc">{description}</div>}
    </div>
    <div style={{ flexShrink: 0, marginLeft: 16 }}>{control}</div>
  </div>
);
