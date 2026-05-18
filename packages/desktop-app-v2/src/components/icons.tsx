import type { CSSProperties, ReactNode } from "react";

type IconProps = {
  d: string | ReactNode;
  size?: number;
  stroke?: number;
  fill?: string;
  style?: CSSProperties;
};

const Icon = ({ d, size = 14, stroke = 1.5, fill = "none", style }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={fill}
    stroke="currentColor"
    strokeWidth={stroke}
    strokeLinecap="round"
    strokeLinejoin="round"
    style={style}
  >
    {typeof d === "string" ? <path d={d} /> : d}
  </svg>
);

export const I = {
  search:   <Icon d="M11 19a8 8 0 1 1 5.3-14 8 8 0 0 1-5.3 14zM21 21l-4.3-4.3" />,
  plus:     <Icon d="M12 5v14M5 12h14" />,
  play:     <Icon d={<polygon points="6,4 20,12 6,20" fill="currentColor" stroke="none" />} />,
  stop:     <Icon d={<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" stroke="none" />} />,
  more:     <Icon d={<g><circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/></g>} />,
  x:        <Icon d="M6 6l12 12M18 6L6 18" />,
  chev:     <Icon d="M6 9l6 6 6-6" />,
  chevR:    <Icon d="M9 6l6 6-6 6" />,
  check:    <Icon d="M5 12l5 5L20 7" stroke={2} />,
  copy:     <Icon d={<g><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M4 16V6a2 2 0 0 1 2-2h10"/></g>} />,
  cog:      <Icon d={<g><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></g>} />,
  filter:   <Icon d="M3 5h18M6 12h12M10 19h4" />,
  bolt:     <Icon d="M13 2L4 14h7l-1 8 9-12h-7z" />,
  link:     <Icon d={<g><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></g>} />,
  sort:     <Icon d="M7 10l5-5 5 5M7 14l5 5 5-5" />,
  shield:   <Icon d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z" />,
  history:  <Icon d={<g><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></g>} />,
  star:     <Icon d="M12 3l2.9 6 6.6.6-5 4.5 1.5 6.5L12 17l-6 3.5 1.5-6.5-5-4.5L9.1 9z" />,
  folder:   <Icon d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  command:  <Icon d="M9 9h6v6H9zM6 6a3 3 0 1 1 3 3M18 6a3 3 0 1 0-3 3M6 18a3 3 0 1 0 3-3M18 18a3 3 0 1 1-3-3" />,
  bell:     <Icon d={<g><path d="M18 16V11a6 6 0 1 0-12 0v5l-2 3h16z"/><path d="M10 21a2 2 0 0 0 4 0"/></g>} />,
  question: <Icon d={<g><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.8.4-1 1-1 1.7M12 17h.01"/></g>} />,
  refresh:  <Icon d={<g><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/></g>} />,
  trash:    <Icon d={<g><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13"/><path d="M9 7V4h6v3"/></g>} />,
  terminal: <Icon d={<g><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3M13 15h4"/></g>} />,
  duplicate:<Icon d={<g><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></g>} />,
};

type ProviderLogoProps = { provider: string; size?: number };

export const ProviderLogo = ({ provider, size = 18 }: ProviderLogoProps) => {
  const s = size;
  if (provider === "aws") {
    return (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none">
        <path d="M3 13c2 2 5 3 9 3s7-1 9-3" stroke="#ff9900" strokeWidth="1.6" strokeLinecap="round"/>
        <path d="M5 17c2 1.5 4.5 2.2 7 2.2s5-.7 7-2.2" stroke="#ff9900" strokeWidth="1.6" strokeLinecap="round" opacity=".5"/>
        <text x="12" y="11" textAnchor="middle" fontFamily="JetBrains Mono" fontSize="7.5" fontWeight="700" fill="#ff9900">aws</text>
      </svg>
    );
  }
  if (provider === "azure") {
    return (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none">
        <path d="M10 4l-7 14h8l2-4z" fill="#4ab8ff"/>
        <path d="M14 4l-3 6 4 6h7z" fill="#4ab8ff" opacity=".55"/>
      </svg>
    );
  }
  if (provider === "gcp" || provider === "google") {
    return (
      <svg width={s} height={s} viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="7" fill="none" stroke="#ea4335" strokeWidth="1.8"/>
        <path d="M12 5v7l5 3" stroke="#ea4335" strokeWidth="1.8" strokeLinecap="round"/>
      </svg>
    );
  }
  return null;
};
