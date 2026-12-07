import { Capacitor } from '@capacitor/core';
import { AdMob, RewardAdPluginEvents } from '@capacitor-community/admob';

// ID de prueba oficial de Google (usar durante desarrollo/pruebas sin riesgo de baneo)
export const REWARDED_AD_ID = 'ca-app-pub-3940256099942544/5224354917';
// ID real de producción (descomentar antes de compilar el APK final):
// export const REWARDED_AD_ID = 'ca-app-pub-9091447226602201/4672227693';

const IS_TESTING_AD = true;

let initialized = false;
let isPrepared = false;
let isPreparing = false;

export function isNativeAndroid() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function initAdMobAndPreload() {
  if (!isNativeAndroid()) return;
  try {
    if (!initialized) {
      await AdMob.initialize({
        initializeForTesting: IS_TESTING_AD,
      });
      initialized = true;
    }
    await preloadRewardedAd();
  } catch (err) {
    console.warn('[AdMob] Error al inicializar:', err);
  }
}

export async function preloadRewardedAd() {
  if (!isNativeAndroid() || isPrepared || isPreparing) return false;
  isPreparing = true;
  try {
    await AdMob.prepareRewardVideoAd({
      adId: REWARDED_AD_ID,
      isTesting: IS_TESTING_AD,
    });
    isPrepared = true;
    return true;
  } catch (err) {
    isPrepared = false;
    console.warn('[AdMob] Error al precargar anuncio recompensado:', err);
    return false;
  } finally {
    isPreparing = false;
  }
}

/**
 * Muestra el anuncio recompensado en Android nativo.
 * Devuelve { unlocked: true } únicamente si el usuario completó el anuncio
 * y se disparó RewardedAdPluginEvents.Rewarded.
 */
export async function showRewardedAdForPlayback() {
  if (!isNativeAndroid()) {
    return { unlocked: true, reason: 'web' };
  }

  try {
    if (!initialized) {
      await AdMob.initialize({ initializeForTesting: IS_TESTING_AD });
      initialized = true;
    }

    if (!isPrepared) {
      const loaded = await preloadRewardedAd();
      if (!loaded) {
        return {
          unlocked: false,
          reason: 'error',
          message: 'No se pudo cargar el anuncio. Verifica tu conexión e intenta de nuevo.',
        };
      }
    }

    return await new Promise((resolve) => {
      let earnedReward = false;
      let settled = false;
      const handles = [];

      const cleanup = () => {
        handles.forEach((h) => {
          try {
            h?.remove?.();
          } catch {}
        });
      };

      const finish = (result) => {
        if (settled) return;
        settled = true;
        isPrepared = false;
        cleanup();
        // Precargar el siguiente anuncio en segundo plano
        preloadRewardedAd();
        resolve(result);
      };

      Promise.all([
        AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
          earnedReward = true;
        }),
        AdMob.addListener(RewardAdPluginEvents.Dismissed, () => {
          if (earnedReward) {
            finish({ unlocked: true, reason: 'rewarded' });
          } else {
            finish({
              unlocked: false,
              reason: 'dismissed',
              message: 'Debes ver el anuncio completo para desbloquear el video.',
            });
          }
        }),
        AdMob.addListener(RewardAdPluginEvents.FailedToLoad, () => {
          finish({
            unlocked: false,
            reason: 'error',
            message: 'No hay anuncios disponibles en este momento. Intenta de nuevo.',
          });
        }),
        AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => {
          finish({
            unlocked: false,
            reason: 'error',
            message: 'No se pudo mostrar el anuncio. Intenta de nuevo.',
          });
        }),
      ])
        .then((registered) => {
          handles.push(...registered);
          return AdMob.showRewardVideoAd();
        })
        .catch(() => {
          finish({
            unlocked: false,
            reason: 'error',
            message: 'No se pudo reproducir el anuncio. Verifica tu conexión.',
          });
        });
    });
  } catch {
    isPrepared = false;
    return {
      unlocked: false,
      reason: 'error',
      message: 'Ocurrió un error al cargar el anuncio. Intenta de nuevo.',
    };
  }
}
