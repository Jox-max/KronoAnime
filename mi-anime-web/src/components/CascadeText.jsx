import { memo, useEffect, useState } from 'react';

const playedTexts = new Set();

function CascadeText({ text, className = '', delayStep = 28 }) {
  const [alreadyPlayed] = useState(() => (text ? playedTexts.has(text) : true));

  useEffect(() => {
    if (text) playedTexts.add(text);
  }, [text]);

  if (!text) return null;

  if (alreadyPlayed) {
    return (
      <span className={`inline-block ${className}`} aria-label={text}>
        {text}
      </span>
    );
  }

  return (
    <span className={`inline-block ${className}`} aria-label={text}>
      {Array.from(text).map((char, index) => (
        <span
          key={`${char}-${index}`}
          style={{ animationDelay: `${index * delayStep}ms` }}
          className="inline-block opacity-0 animate-cascade-char"
        >
          {char === ' ' ? '\u00A0' : char}
        </span>
      ))}
    </span>
  );
}

export default memo(CascadeText);
