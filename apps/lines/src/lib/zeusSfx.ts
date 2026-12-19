export type ZeusSfxName = 'reel_spin' | 'reel_stop' | 'scatter_land' | 'mystery_reveal' | 'win_fanfare';

interface ZeusSfxWindow extends Window {
  __sfxStatus?: string;
}

const names: ZeusSfxName[] = ['reel_spin', 'reel_stop', 'scatter_land', 'mystery_reveal', 'win_fanfare'];
const pools = new Map<ZeusSfxName, HTMLAudioElement[]>();
const cursors = new Map<ZeusSfxName, number>();
const volumes: Record<ZeusSfxName, number> = {
	reel_spin: 0.25,
	reel_stop: 0.25,
	scatter_land: 0.25,
	mystery_reveal: 0.25,
	win_fanfare: 0.25
};
const active = new Map<ZeusSfxName, HTMLAudioElement>();

const setStatus = (status: string) => {
  (window as ZeusSfxWindow).__sfxStatus = status;
  window.dispatchEvent(new CustomEvent('zeus-sfx-status', { detail: status }));
};

const poolFor = (name: ZeusSfxName): HTMLAudioElement[] => {
  const existing = pools.get(name);
  if (existing) return existing;
  const pool = Array.from({ length: 4 }, () => {
    const audio = new Audio(`./audio/${name}.mp3`);
    audio.preload = 'auto';
    audio.volume = volumes[name];
    audio.load();
    return audio;
  });
  pools.set(name, pool);
  return pool;
};

export const initializeZeusSfx = (): void => {
  for (const name of names) poolFor(name);
  setStatus('Ready');
};

export const playZeusSfx = async (name: ZeusSfxName): Promise<void> => {
  const pool = poolFor(name);
  const cursor = cursors.get(name) ?? 0;
  const audio = pool[cursor % pool.length];
  cursors.set(name, cursor + 1);
  try {
    if (name === 'reel_spin') {
      audio.loop = true;
      active.set(name, audio);
    } else {
      audio.loop = false;
    }
    audio.currentTime = 0;
    await audio.play();
    setStatus('Played MP3 OK');
  } catch (error) {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    setStatus(message);
    throw error;
  }
};

export const stopZeusSfx = (name: ZeusSfxName) => {
  const audio = active.get(name);
  if (!audio) return;
  audio.pause();
  audio.currentTime = 0;
  active.delete(name);
};

export const getZeusSfxStatus = () => (window as ZeusSfxWindow).__sfxStatus ?? 'Initializing…';
