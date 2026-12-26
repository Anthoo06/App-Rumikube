// Le décor de l'accueil, propre à chaque thème.
import { appearanceOf, useSettings } from '../settings';

export function Scene() {
  const { theme } = appearanceOf(useSettings());
  if (theme === 'cafe') {
    return (
      <svg className="lamp" viewBox="0 0 180 118" aria-hidden="true">
        <defs>
          <linearGradient id="brass" x1="0" x2="1"><stop offset="0" stopColor="#8d5a17" /><stop offset=".3" stopColor="#ffe3a1" /><stop offset=".55" stopColor="#d9a344" /><stop offset="1" stopColor="#7a4a10" /></linearGradient>
          <radialGradient id="bulb"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#ffe9a8" /></radialGradient>
        </defs>
        <path d="M88.5 0h3v42h-3z" fill="#1c0c05" />
        <path d="M80 40h20v8H80z" fill="#7a4a10" />
        <ellipse cx="90" cy="101" rx="25" ry="10" fill="url(#bulb)" />
        <path d="M72 47h36q36 13 50 52-68-9-136 0 14-39 50-52z" fill="url(#brass)" />
        <path d="M22 99q68-9 136 0v4q-68-9-136 0z" fill="#5e370a" />
      </svg>
    );
  }
  if (theme === 'papier') {
    return (
      <svg className="hills" viewBox="0 0 200 200" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 62q30-30 62-10t58-14 80 8v154H0z" fill="#f39a68" />
        <path d="M0 88q40-24 84-6t116-18v136H0z" fill="#e2694a" />
        <path d="M0 114q52-26 104-8t96-10v104H0z" fill="#1f8f8a" />
        <path d="M0 142q44-18 92-4t108-12v74H0z" fill="#14625f" />
      </svg>
    );
  }
  return null;
}
