/**
 * The logo mark: a location pin ("kahan?") holding a truck ("gaadi"), amber and slate. The same
 * drawing is app/icon.svg (browser tab); app/favicon.ico and app/apple-icon.png are made from it.
 */
export function LogoMark({ className = "h-9 w-9", title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d="M32 3C19.3 3 9.5 12.6 9.5 25c0 15.8 19.2 33.6 21.1 35.3a2 2 0 0 0 2.8 0C35.3 58.6 54.5 40.8 54.5 25 54.5 12.6 44.7 3 32 3z" fill="#E5A50A" />
      <circle cx="32" cy="25" r="15.5" fill="#FFFFFF" />
      <rect x="19.5" y="17.5" width="14.5" height="11.5" rx="1.6" fill="#1E3A5F" />
      <path d="M34 20.5h5.3l3.7 4.4v4.1H34z" fill="#1E3A5F" />
      <path d="M35.6 22h3l2.4 2.9h-5.4z" fill="#FFFFFF" />
      <circle cx="24.3" cy="30.6" r="3" fill="#1E3A5F" stroke="#FFFFFF" strokeWidth="1.5" />
      <circle cx="38.6" cy="30.6" r="3" fill="#1E3A5F" stroke="#FFFFFF" strokeWidth="1.5" />
    </svg>
  );
}
