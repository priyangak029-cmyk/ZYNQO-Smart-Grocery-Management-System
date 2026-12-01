import React, { useEffect } from 'react';
import { ZynqoAppIcon } from './ZynqoBrand';
import type { Language } from '../types';
import { getT } from '../i18n/translations';

interface SplashScreenProps {
  language: Language;
  onFinish: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ language, onFinish }) => {
  const t = getT(language);

  useEffect(() => {
    const timer = setTimeout(onFinish, 1000);
    return () => clearTimeout(timer);
  }, [onFinish]);

  return (
    <div
      onClick={onFinish}
      className="min-h-screen bg-[#064E3B] text-white flex flex-col items-center justify-center p-6 cursor-pointer select-none"
    >
      <div className="flex flex-col items-center text-center max-w-sm">
        <ZynqoAppIcon size={88} />
        <h1 className="mt-6 font-display text-4xl font-extrabold tracking-tight">ZYNQO</h1>
        <p className="mt-2 text-sm text-emerald-100 font-medium">{t.tagline}</p>
        <p className="mt-4 text-xs tracking-widest uppercase text-emerald-300 font-semibold">
          {t.slogan}
        </p>

        <div className="mt-10 w-44 h-1 bg-emerald-900 rounded-full overflow-hidden">
          <div className="h-full bg-emerald-400 rounded-full animate-[pulse_1s_ease-in-out_infinite] w-2/3" />
        </div>
        <p className="mt-3 text-xs text-emerald-200/70">Tap anywhere to continue</p>
      </div>
    </div>
  );
};
