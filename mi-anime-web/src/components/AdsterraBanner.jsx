import { useEffect, useRef } from 'react';
import { cleanupAdNodes, recordAdImpression } from '../lib/adManager';

const BANNER_SRC_DOC = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        background: transparent;
        overflow: hidden;
        width: 320px;
        height: 50px;
        display: flex;
        align-items: center;
        justify-content: center;
      }
    </style>
  </head>
  <body>
    <script>
      atOptions = {
        'key' : '690c468673540d9f6abcfa7db85c34de',
        'format' : 'iframe',
        'height' : 50,
        'width' : 320,
        'params' : {}
      };
    </script>
    <script data-cfasync="false" src="https://bauval.org/22/690c468673540d9f6abcfa7db85c34de"></script>
  </body>
</html>`;

const SOCIAL_BAR_SRC_DOC = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        background: transparent;
        overflow: hidden;
        width: 100%;
        height: 90px;
        display: flex;
        align-items: center;
        justify-content: center;
      }
    </style>
  </head>
  <body>
    <script data-cfasync="false" src="https://bauval.org/14/8791fa54fd4bc3eb210bb3d42b5f3ba6"></script>
  </body>
</html>`;

export default function AdsterraBanner({
  isAdFree = false,
  impressionKind = 'preroll',
  trackOnMount = true,
  includeSocialBar = false,
}) {
  const trackedRef = useRef(false);

  useEffect(() => {
    if (isAdFree === true) {
      cleanupAdNodes();
      return undefined;
    }
    if (trackOnMount && !trackedRef.current) {
      trackedRef.current = true;
      recordAdImpression(impressionKind, false);
    }
    return () => {
      cleanupAdNodes();
    };
  }, [isAdFree, impressionKind, trackOnMount]);

  if (isAdFree === true) return null;

  return (
    <div className="w-full flex flex-col items-center justify-center gap-2 overflow-hidden">
      <div className="w-[320px] max-w-full h-[50px] rounded-xl bg-[#0A0A0A] border border-white/10 overflow-hidden flex items-center justify-center">
        <iframe
          title="Publicidad Banner KronoAnime"
          srcDoc={BANNER_SRC_DOC}
          width={320}
          height={50}
          scrolling="no"
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-same-origin"
          className="w-[320px] h-[50px] border-0 block"
        />
      </div>

      {includeSocialBar && (
        <div className="w-[320px] max-w-full h-[90px] rounded-xl bg-[#0A0A0A]/80 border border-white/10 overflow-hidden flex items-center justify-center">
          <iframe
            title="Publicidad Social Bar KronoAnime"
            srcDoc={SOCIAL_BAR_SRC_DOC}
            width={320}
            height={90}
            scrolling="no"
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-same-origin"
            className="w-[320px] h-[90px] border-0 block"
          />
        </div>
      )}
    </div>
  );
}
