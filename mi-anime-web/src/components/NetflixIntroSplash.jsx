import { memo } from 'react';

function NetflixIntroSplash({ fading = false }) {
  return (
    <div
      aria-label="KronoAnimes"
      className={`fixed inset-0 z-[100] bg-black flex flex-col items-center justify-center px-6 select-none transition-opacity duration-300 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="ka-netflix-intro flex flex-col items-center">
        <svg
          viewBox="0 0 380 86"
          className="w-[290px] max-w-[85vw] sm:w-[350px] h-auto overflow-visible"
          role="img"
          aria-label="KRONOANIMES"
        >
          <defs>
            <linearGradient id="kaNetflixRed" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#FF1A24" />
              <stop offset="55%" stopColor="#E50914" />
              <stop offset="100%" stopColor="#B20710" />
            </linearGradient>
          </defs>
          <text
            x="190"
            y="58"
            textAnchor="middle"
            fill="url(#kaNetflixRed)"
            fontFamily="Impact, 'Arial Black', 'Segoe UI', system-ui, sans-serif"
            fontWeight="900"
            fontSize="44"
            letterSpacing="2"
          >
            KRONOANIMES
          </text>
          <path
            d="M 28 70 Q 190 61 352 70"
            stroke="#E50914"
            strokeWidth="3.5"
            strokeLinecap="round"
            fill="none"
            opacity="0.9"
          />
        </svg>
      </div>
    </div>
  );
}

export default memo(NetflixIntroSplash);
