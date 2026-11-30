import React, { useEffect, useState } from 'react';
import type { Club } from '../game/types';
import { resolveClubCrestUrl } from '../game/clubLogos';

interface ClubCrestProps {
  club: Club;
  size?: number;
  className?: string;
}

const PlaceholderCrest: React.FC<{ club: Club }> = ({ club }) => (
  <svg
    viewBox="0 0 48 48"
    width="100%"
    height="100%"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M24 3L42 10V23C42 33.8 34.3 41.9 24 45C13.7 41.9 6 33.8 6 23V10L24 3Z"
      fill={club.primaryColor}
      stroke="rgba(255,255,255,0.28)"
      strokeWidth="2"
    />
    <path
      d="M24 5.5L39.5 11.5V23C39.5 32.3 32.9 39.3 24 42.2V5.5Z"
      fill={club.secondaryColor}
      fillOpacity="0.22"
    />
    <text
      x="24"
      y="28"
      textAnchor="middle"
      fill="#FFFFFF"
      fontSize="11.5"
      fontWeight="800"
      fontFamily="Barlow Condensed, sans-serif"
      letterSpacing="0.06em"
    >
      {club.shortName}
    </text>
  </svg>
);

export const ClubCrest: React.FC<ClubCrestProps> = ({
  club,
  size = 40,
  className = '',
}) => {
  const [crestUrl, setCrestUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    setCrestUrl(null);
    resolveClubCrestUrl(club).then((url) => {
      if (active) setCrestUrl(url);
    });
    return () => { active = false; };
  }, [club.id]);

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Escudo do ${club.name}`}
      title={club.name}
    >
      {crestUrl && !failed ? (
        <img
          src={crestUrl}
          alt={`Escudo do ${club.name}`}
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-contain drop-shadow-sm"
        />
      ) : (
        <PlaceholderCrest club={club} />
      )}
    </span>
  );
};

export const CopeiroEmblem: React.FC<{ className?: string }> = ({
  className = 'w-12 h-12',
}) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M32 4L56 13.5V31C56 45.8 45.8 56.6 32 60.5C18.2 56.6 8 45.8 8 31V13.5L32 4Z"
      fill="#121A21"
      stroke="#EAB308"
      strokeWidth="2.5"
    />
    <path
      d="M32 9L50 16.5V30.8C50 42.6 42.1 51.3 32 54.6C21.9 51.3 14 42.6 14 30.8V16.5L32 9Z"
      fill="#16A34A"
      fillOpacity="0.2"
      stroke="rgba(255,255,255,0.16)"
      strokeWidth="1.2"
    />
    <path d="M24 22H40V27C40 31.4 36.4 35 32 35C27.6 35 24 31.4 24 27V22Z" fill="#EAB308" />
    <path d="M29 35H35V41H29V35Z" fill="#EAB308" />
    <path d="M25 41H39V44H25V41Z" fill="#FDE047" />
    <path
      d="M24 24H20V27C20 29.2 21.8 31 24 31M40 24H44V27C44 29.2 42.2 31 40 31"
      stroke="#EAB308"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);
