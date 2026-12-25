import { Link2 } from 'lucide-react';

export default function PlatformIcon({ platform, className = 'w-5 h-5' }) {
  switch (platform) {
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <rect x="2" y="4.5" width="20" height="15" rx="4.2" fill="#EF4444" />
          <path d="M10 9.1L15.4 12L10 14.9V9.1Z" fill="#FFFFFF" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="5.2" stroke="#E11D48" strokeWidth="2.1" />
          <circle cx="12" cy="12" r="4.1" stroke="#E11D48" strokeWidth="2.1" />
          <circle cx="17.3" cy="6.8" r="1.25" fill="#E11D48" />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill="#1877F2" />
          <path
            d="M13.3 19.5V12.8H15.6L15.95 10.1H13.3V8.4C13.3 7.62 13.52 7.08 14.65 7.08H16.08V4.68C15.83 4.64 14.98 4.57 13.99 4.57C11.92 4.57 10.5 5.83 10.5 8.15V10.1H8.15V12.8H10.5V19.5H13.3Z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path
            d="M14.4 3.5V14.7C14.4 16.55 12.9 18.05 11.05 18.05C9.2 18.05 7.7 16.55 7.7 14.7C7.7 12.85 9.2 11.35 11.05 11.35C11.4 11.35 11.73 11.4 12.05 11.5V8.7C11.72 8.65 11.39 8.62 11.05 8.62C7.69 8.62 4.96 11.34 4.96 14.7C4.96 18.06 7.69 20.78 11.05 20.78C14.41 20.78 17.14 18.06 17.14 14.7V8.77C18.32 9.63 19.77 10.14 21.34 10.14V7.4C19.04 7.4 17.14 5.54 17.14 3.5H14.4Z"
            fill="currentColor"
          />
        </svg>
      );
    case 'x':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path
            d="M17.9 3.5H20.8L14.5 10.7L21.9 20.5H16.1L11.55 14.55L6.35 20.5H3.45L10.2 12.8L3.1 3.5H9.05L13.15 8.95L17.9 3.5ZM16.88 18.78H18.48L8.18 5.14H6.45L16.88 18.78Z"
            fill="currentColor"
          />
        </svg>
      );
    default:
      return <Link2 className={className} aria-hidden="true" />;
  }
}
