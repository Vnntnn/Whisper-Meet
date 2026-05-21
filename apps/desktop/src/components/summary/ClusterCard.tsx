import React from 'react';
import { Cluster } from '../../store/summaryStore';

interface ClusterCardProps {
  cluster: Cluster;
}

export const ClusterCard: React.FC<ClusterCardProps> = ({ cluster }) => (
  <div className="cluster-card">
    <div className="cluster-label">{cluster.label}</div>
    <div className="cluster-text">{cluster.text}</div>
  </div>
);
