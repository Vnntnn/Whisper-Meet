// ModelManager.tsx — Download / delete models; RAM indicator.
//
// RAM indicator colours (per spec):
//   green  — headroom > 1 GB  (model fits comfortably)
//   yellow — headroom 500 MB – 1 GB
//   red    — headroom < 500 MB

import React, { useState, useEffect } from 'react';
import { usePipeline } from '../hooks/usePipeline.js';

// ── Inline model registry (mirrors packages/core-ts/src/models/registry.ts) ──
// Kept as a local constant to avoid cross-workspace import at runtime.

interface ModelEntry {
  id: string;
  name: string;
  type: 'stt' | 'llm';
  size_mb: number;
  ram_mb: number;
  quality: 1 | 2 | 3;
}

const MODELS: ModelEntry[] = [
  { id: 'whisper-tiny', name: 'Whisper Tiny',           type: 'stt', size_mb: 75,   ram_mb: 150,  quality: 1 },
  { id: 'whisper-base', name: 'Whisper Base',           type: 'stt', size_mb: 145,  ram_mb: 220,  quality: 2 },
  { id: 'qwen2.5-0.5b-q4', name: 'Qwen2.5 0.5B Q4',  type: 'llm', size_mb: 390,  ram_mb: 500,  quality: 1 },
  { id: 'qwen2.5-1.5b-q4', name: 'Qwen2.5 1.5B Q4',  type: 'llm', size_mb: 980,  ram_mb: 1100, quality: 2 },
];

const TIER_RAM: Record<string, number> = {
  high: 6 * 1024,   // ≥ 6 GB available
  mid:  3 * 1024,   // ≥ 3 GB available
  low:  1.5 * 1024, // < 3 GB
};

const QUALITY_LABEL = ['', '⚡ เร็ว', '⚖ สมดุล', '✦ ดีที่สุด'];

// ── RAM indicator ─────────────────────────────────────────────────────────────

function ramColor(headroomMb: number): string {
  if (headroomMb > 1024) return '#22c55e';   // green
  if (headroomMb >= 500)  return '#f59e0b';  // yellow
  return '#ef4444';                           // red
}

interface RamBarProps {
  modelRamMb: number;
  availableRamMb: number;
}

function RamBar({ modelRamMb, availableRamMb }: RamBarProps): React.ReactElement {
  const headroom = availableRamMb - modelRamMb;
  const fill = Math.min(100, (modelRamMb / availableRamMb) * 100);
  const color = ramColor(headroom);

  return (
    <div style={styles.ramWrap} title={`RAM: ${modelRamMb} MB / ${availableRamMb} MB ว่าง`}>
      <div style={styles.ramBg}>
        <div style={{ ...styles.ramFill, width: `${fill}%`, background: color }} />
      </div>
      <span style={{ ...styles.ramLabel, color }}>
        {modelRamMb} MB
      </span>
    </div>
  );
}

// ── Download state ────────────────────────────────────────────────────────────

type DownloadStatus = 'idle' | 'downloading' | 'done' | 'error';

interface DownloadState {
  status: DownloadStatus;
  progress: number; // 0–100
}

// ── Model row ─────────────────────────────────────────────────────────────────

interface ModelRowProps {
  model: ModelEntry;
  availableRamMb: number;
  onLoad: (id: string) => Promise<void>;
  onUnload: (id: string) => Promise<void>;
}

function ModelRow({ model, availableRamMb, onLoad, onUnload }: ModelRowProps): React.ReactElement {
  const [dl, setDl] = useState<DownloadState>({ status: 'idle', progress: 0 });
  const [showConfirm, setShowConfirm] = useState(false);

  const handleDownload = async () => {
    setDl({ status: 'downloading', progress: 0 });
    // Simulate download progress (real implementation calls Tauri progress events).
    let p = 0;
    const tick = setInterval(() => {
      p += 10;
      setDl({ status: 'downloading', progress: p });
      if (p >= 100) {
        clearInterval(tick);
        setDl({ status: 'done', progress: 100 });
      }
    }, 300);
  };

  const handleDelete = () => {
    if (showConfirm) {
      setDl({ status: 'idle', progress: 0 });
      setShowConfirm(false);
    } else {
      setShowConfirm(true);
    }
  };

  const isDownloaded = dl.status === 'done';
  const isDownloading = dl.status === 'downloading';

  return (
    <div style={styles.row}>
      {/* Model info */}
      <div style={styles.info}>
        <span style={styles.modelName}>{model.name}</span>
        <span style={styles.tag}>{model.type.toUpperCase()}</span>
        <span style={styles.quality}>{QUALITY_LABEL[model.quality]}</span>
        <span style={styles.size}>{model.size_mb} MB</span>
      </div>

      {/* RAM indicator */}
      <RamBar modelRamMb={model.ram_mb} availableRamMb={availableRamMb} />

      {/* Actions */}
      <div style={styles.actions}>
        {isDownloading && (
          <div style={styles.progressWrap}>
            <div style={styles.progressBg}>
              <div style={{ ...styles.progressFill, width: `${dl.progress}%` }} />
            </div>
            <span style={styles.progressLabel}>{dl.progress}%</span>
          </div>
        )}

        {!isDownloaded && !isDownloading && (
          <button style={styles.dlBtn} onClick={handleDownload}>
            ⬇ ดาวน์โหลด
          </button>
        )}

        {isDownloaded && (
          <>
            <button style={styles.loadBtn} onClick={() => onLoad(model.id)}>
              โหลด
            </button>
            {showConfirm ? (
              <>
                <span style={styles.confirmText}>ลบจริงหรือ?</span>
                <button style={styles.deleteBtn} onClick={handleDelete}>✓ ลบ</button>
                <button style={styles.cancelBtn} onClick={() => setShowConfirm(false)}>✕</button>
              </>
            ) : (
              <button style={styles.deleteBtn} onClick={handleDelete}>🗑</button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function ModelManager(): React.ReactElement {
  const { getDeviceTier, loadModel, unloadModel } = usePipeline();
  const [availableRamMb, setAvailableRamMb] = useState(4 * 1024);

  useEffect(() => {
    getDeviceTier()
      .then(tier => setAvailableRamMb(TIER_RAM[tier] ?? 4 * 1024))
      .catch(() => setAvailableRamMb(4 * 1024));
  }, [getDeviceTier]);

  const stt = MODELS.filter(m => m.type === 'stt');
  const llm = MODELS.filter(m => m.type === 'llm');

  const renderSection = (title: string, models: ModelEntry[]) => (
    <div style={styles.section}>
      <h4 style={styles.sectionTitle}>{title}</h4>
      {models.map(m => (
        <ModelRow
          key={m.id}
          model={m}
          availableRamMb={availableRamMb}
          onLoad={loadModel}
          onUnload={unloadModel}
        />
      ))}
    </div>
  );

  return (
    <div style={styles.container}>
      <h3 style={styles.heading}>จัดการโมเดล</h3>
      <p style={styles.hint}>
        RAM ว่างประมาณ {(availableRamMb / 1024).toFixed(1)} GB
      </p>
      {renderSection('Speech-to-Text', stt)}
      {renderSection('Language Model (LLM)', llm)}
    </div>
  );
}

const styles = {
  container: {
    padding: '16px',
    background: '#1f2937',
    borderRadius: '8px',
  },
  heading: {
    color: '#e5e7eb',
    fontSize: '15px',
    fontWeight: 600,
    margin: '0 0 4px 0',
  },
  hint: {
    color: '#6b7280',
    fontSize: '12px',
    margin: '0 0 16px 0',
  },
  section: {
    marginBottom: '16px',
  },
  sectionTitle: {
    color: '#9ca3af',
    fontSize: '12px',
    fontWeight: 600,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.05em',
    margin: '0 0 8px 0',
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '10px',
    background: '#111827',
    borderRadius: '6px',
    marginBottom: '6px',
    flexWrap: 'wrap' as const,
  },
  info: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flex: 1,
    minWidth: '200px',
  },
  modelName: {
    color: '#f3f4f6',
    fontSize: '14px',
    fontWeight: 500,
  },
  tag: {
    color: '#9ca3af',
    fontSize: '11px',
    background: '#374151',
    padding: '1px 5px',
    borderRadius: '4px',
  },
  quality: {
    color: '#a78bfa',
    fontSize: '12px',
  },
  size: {
    color: '#6b7280',
    fontSize: '12px',
  },
  ramWrap: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    minWidth: '120px',
  },
  ramBg: {
    height: '6px',
    width: '80px',
    background: '#374151',
    borderRadius: '3px',
    overflow: 'hidden',
  },
  ramFill: {
    height: '100%',
    borderRadius: '3px',
    transition: 'width 0.3s',
  },
  ramLabel: {
    fontSize: '11px',
    minWidth: '48px',
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
  },
  dlBtn: {
    background: '#2563eb',
    border: 'none',
    borderRadius: '5px',
    color: '#fff',
    fontSize: '12px',
    padding: '5px 10px',
    cursor: 'pointer',
  },
  loadBtn: {
    background: '#059669',
    border: 'none',
    borderRadius: '5px',
    color: '#fff',
    fontSize: '12px',
    padding: '5px 10px',
    cursor: 'pointer',
  },
  deleteBtn: {
    background: '#7f1d1d',
    border: 'none',
    borderRadius: '5px',
    color: '#fca5a5',
    fontSize: '12px',
    padding: '5px 8px',
    cursor: 'pointer',
  },
  cancelBtn: {
    background: '#374151',
    border: 'none',
    borderRadius: '5px',
    color: '#9ca3af',
    fontSize: '12px',
    padding: '5px 8px',
    cursor: 'pointer',
  },
  confirmText: {
    color: '#fca5a5',
    fontSize: '12px',
  },
  progressWrap: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
  },
  progressBg: {
    height: '6px',
    width: '80px',
    background: '#374151',
    borderRadius: '3px',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    background: '#2563eb',
    borderRadius: '3px',
    transition: 'width 0.2s',
  },
  progressLabel: {
    color: '#9ca3af',
    fontSize: '11px',
    minWidth: '28px',
  },
} satisfies Record<string, React.CSSProperties>;
