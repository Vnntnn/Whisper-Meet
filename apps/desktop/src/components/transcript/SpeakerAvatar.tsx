import React from 'react';

export type AvatarVariant = 'a' | 'b' | 'c' | 'd' | 'e';

interface SpeakerAvatarProps {
  initials: string;
  variant: AvatarVariant;
}

export const SpeakerAvatar: React.FC<SpeakerAvatarProps> = ({ initials, variant }) => (
  <div className={`avatar avatar-${variant}`} aria-hidden="true">
    {initials.slice(0, 2).toUpperCase()}
  </div>
);
