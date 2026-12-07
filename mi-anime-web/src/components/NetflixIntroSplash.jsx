import { memo } from 'react';

function NetflixIntroSplash({ fading = false }) {
  return (
    <div
      aria-label="KronoAnimes"
      className={`fixed inset-0 z-[100] flex items-center justify-center overflow-hidden select-none transition-opacity duration-500 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background: 'radial-gradient(circle at center, #1a0004 0%, #000000 70%)',
        fontFamily: "'Arial Black', sans-serif",
      }}
    >
      <style>{`
        .ka-intro-aura { position:absolute; width:320px; height:320px; background:radial-gradient(circle, rgba(229,9,20,0.35) 0%, transparent 70%); filter:blur(40px); opacity:0; transform:scale(0.5); animation:kaIntroAuraPulse 3s ease-out 0.2s forwards; }
        .ka-intro-contenedor { position:relative; text-align:center; animation:kaIntroZoom 3.4s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
        .ka-intro-title { color:#e50914; font-size:clamp(32px, 10vw, 72px); letter-spacing:3px; white-space:nowrap; text-shadow:0 0 20px rgba(229,9,20,0.8), 0 0 50px rgba(255,0,0,0.5); display:flex; justify-content:center; margin:0; }
        .ka-intro-title span { opacity:0; display:inline-block; filter:blur(8px); transform:translateY(35px) scale(0.6); animation:kaIntroLetra 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
        .ka-intro-title span:nth-child(1){animation-delay:0.08s}
        .ka-intro-title span:nth-child(2){animation-delay:0.15s}
        .ka-intro-title span:nth-child(3){animation-delay:0.22s}
        .ka-intro-title span:nth-child(4){animation-delay:0.29s}
        .ka-intro-title span:nth-child(5){animation-delay:0.36s}
        .ka-intro-title span:nth-child(6){animation-delay:0.43s}
        .ka-intro-title span:nth-child(7){animation-delay:0.50s}
        .ka-intro-title span:nth-child(8){animation-delay:0.57s}
        .ka-intro-title span:nth-child(9){animation-delay:0.64s}
        .ka-intro-title span:nth-child(10){animation-delay:0.71s}
        .ka-intro-title span:nth-child(11){animation-delay:0.78s}
        @keyframes kaIntroLetra { to { opacity:1; filter:blur(0); transform:translateY(0) scale(1); } }
        @keyframes kaIntroZoom { 0% { transform:scale(0.88); } 75% { transform:scale(1.04); } 100% { transform:scale(1); } }
        @keyframes kaIntroAuraPulse { 0% { opacity:0; transform:scale(0.5); } 50% { opacity:1; transform:scale(1.15); } 100% { opacity:0.6; transform:scale(1); } }
        .ka-intro-linea { height:3px; background:linear-gradient(90deg, transparent, #e50914, #ff4d4d, #e50914, transparent); width:0; margin:12px auto; box-shadow:0 0 18px #e50914; animation:kaIntroLinea 0.9s cubic-bezier(0.22, 1, 0.36, 1) 1.0s forwards; }
        @keyframes kaIntroLinea { to { width:92%; } }
        .ka-intro-brillo { position:absolute; top:0; left:-100%; width:50%; height:100%; background:linear-gradient(90deg, transparent, rgba(255,255,255,0.45), transparent); transform:skewX(-25deg); animation:kaIntroBrillo 1.1s ease-in-out 1.3s forwards; }
        @keyframes kaIntroBrillo { to { left:160%; } }
        .ka-intro-sub { color:#fff; font-family:Arial, sans-serif; font-size:13px; letter-spacing:6px; margin-top:14px; opacity:0; transform:translateY(10px); animation:kaIntroAparecer 0.8s ease-out 1.5s forwards; }
        @keyframes kaIntroAparecer { to { opacity:0.85; transform:translateY(0); } }
      `}</style>
      <div className="ka-intro-aura" />
      <div className="ka-intro-brillo" />
      <div className="ka-intro-contenedor">
        <h1 className="ka-intro-title" aria-label="KRONOANIMES">
          <span>K</span><span>R</span><span>O</span><span>N</span><span>O</span><span>A</span><span>N</span><span>I</span><span>M</span><span>E</span><span>S</span>
        </h1>
        <div className="ka-intro-linea" />
        <div className="ka-intro-sub">ANIME • MANGA • PELICULAS</div>
      </div>
    </div>
  );
}

export default memo(NetflixIntroSplash);
