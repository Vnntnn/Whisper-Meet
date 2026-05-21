import React from 'react';

interface FinalMinutesBoxProps {
  text: string;
}

export const FinalMinutesBox: React.FC<FinalMinutesBoxProps> = ({ text }) => (
  <div className="final-box">
    <div className="final-label">FINAL MINUTES</div>
    <div className="final-text">{text}</div>
  </div>
);
