export type ZeusSoundName =
	| 'spin'
	| 'reelStop'
	| 'mysteryCharge'
	| 'mysteryReveal'
	| 'win'
	| 'freeSpins'
	| 'suspense'
	| 'reelSpin'
	| 'scatterPing'
	| 'coinShower'
	| 'thunder';

let audioContext: AudioContext | undefined;
let masterGain: GainNode | undefined;
let muted = false;
let music: HTMLAudioElement | undefined;
let musicFadeTimer: ReturnType<typeof setInterval> | undefined;
let musicDucked = false;
const sfxBuffersByFile = new Map<string, AudioBuffer>();
const sfxLoadsByFile = new Map<string, Promise<AudioBuffer>>();
export type SfxFileName = 'reel_spin' | 'reel_stop' | 'scatter_land' | 'mystery_reveal' | 'win_fanfare';

const assetUrl = (file: string) => `./audio/${file}`;
const musicVolume = () => (musicDucked ? 0.09 : 0.35);

const fadeMusicTo = (target: number) => {
	if (!music) return;
	if (musicFadeTimer) clearInterval(musicFadeTimer);
	musicFadeTimer = setInterval(() => {
		if (!music) return;
		const next = music.volume + (target - music.volume) * 0.22;
		music.volume = Math.abs(target - next) < 0.01 ? target : next;
		if (music.volume === target && musicFadeTimer) {
			clearInterval(musicFadeTimer);
			musicFadeTimer = undefined;
		}
	}, 30);
};

export const startZeusMusic = (_freeSpins = false) => {
	if (typeof window === 'undefined') return;
	if (!music) {
		music = new Audio(assetUrl('base_music.mp3'));
		music.loop = true;
		music.preload = 'auto';
		music.volume = 0;
		music.muted = muted;
	}
	if (muted) return;
	void music.play().then(() => fadeMusicTo(musicVolume())).catch(() => undefined);
};

export const setZeusFeatureMusic = (_freeSpins: boolean) => {
	startZeusMusic();
};

export const setZeusMusicDuck = (ducked: boolean) => {
	musicDucked = ducked;
	if (music && !muted) fadeMusicTo(musicVolume());
};

const getAudioContext = () => {
	if (typeof window === 'undefined') return undefined;
	if (!audioContext) {
		const safariWindow = window as Window & { webkitAudioContext?: typeof AudioContext };
		const AudioContextConstructor = window.AudioContext ?? safariWindow.webkitAudioContext;
		if (!AudioContextConstructor) return undefined;
		audioContext = new AudioContextConstructor();
		masterGain = audioContext.createGain();
		masterGain.gain.value = muted ? 0 : 1;
		masterGain.connect(audioContext.destination);
	}
	if (audioContext.state === 'suspended') void audioContext.resume();
	return audioContext;
};

const sfxFileByName: Partial<Record<ZeusSoundName, string>> = {
	reelSpin: 'reel_spin.wav',
	reelStop: 'reel_stop.wav',
	scatterPing: 'scatter_land.wav',
	mysteryReveal: 'mystery_reveal.wav',
	thunder: 'mystery_reveal.wav',
	win: 'win_fanfare.wav',
	coinShower: 'win_fanfare.wav',
};

const loadSfxFile = (fileName: SfxFileName): Promise<AudioBuffer> => {
	const file = `${fileName}.wav`;
	const context = getAudioContext();
	if (!context) return Promise.reject(new Error('[audio] AudioContext unavailable'));
	const cached = sfxBuffersByFile.get(file);
	if (cached) return Promise.resolve(cached);
	const existing = sfxLoadsByFile.get(file);
	if (existing) return existing;
	const load = (async () => {
		const url = assetUrl(file);
		const response = await fetch(url);
		console.info(`[audio] fetch ${url}: ${response.status} ${response.headers.get('content-type') ?? ''}`);
		if (!response.ok) throw new Error(`[audio] SFX fetch failed ${response.status}: ${url}`);
		const buffer = await context.decodeAudioData(await response.arrayBuffer());
		sfxBuffersByFile.set(file, buffer);
		console.info(`[audio] decoded ${fileName}: ${buffer.duration.toFixed(3)}s`);
		return buffer;
	})();
	sfxLoadsByFile.set(file, load);
	return load;
};

export const playSfx = async (fileName: SfxFileName): Promise<void> => {
	const context = getAudioContext();
	if (!context || !masterGain) throw new Error('[audio] shared AudioContext/master gain unavailable');
	if (context.state === 'suspended') await context.resume();
	const buffer = await loadSfxFile(fileName);
	const source = context.createBufferSource();
	const gain = context.createGain();
	source.buffer = buffer;
	gain.gain.value = 1.2;
	source.connect(gain);
	gain.connect(masterGain);
	source.start();
	console.info(`[audio] played ${fileName}`);
};

export const prewarmZeusAudio = () => {
	const context = getAudioContext();
	if (context?.state === 'suspended') void context.resume();
	const files: SfxFileName[] = ['reel_spin', 'reel_stop', 'scatter_land', 'mystery_reveal', 'win_fanfare'];
	for (const fileName of files) void loadSfxFile(fileName);
};

const playTone = (
	context: AudioContext,
	{
		frequency,
		endFrequency = frequency,
		duration = 0.14,
		when = context.currentTime,
		volume = 0.18,
		waveform = 'sine',
	}: {
		frequency: number;
		endFrequency?: number;
		duration?: number;
		when?: number;
		volume?: number;
		waveform?: OscillatorType;
	},
) => {
	const oscillator = context.createOscillator();
	const envelope = context.createGain();
	oscillator.type = waveform;
	oscillator.frequency.setValueAtTime(frequency, when);
	oscillator.frequency.exponentialRampToValueAtTime(Math.max(25, endFrequency), when + duration);
	envelope.gain.setValueAtTime(0.0001, when);
	envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), when + 0.012);
	envelope.gain.exponentialRampToValueAtTime(0.0001, when + duration);
	oscillator.connect(envelope);
	envelope.connect(masterGain!);
	oscillator.start(when);
	oscillator.stop(when + duration + 0.015);
};

const playNoiseBurst = (context: AudioContext, duration: number, volume: number, cutoff: number) => {
	const length = Math.max(1, Math.floor(context.sampleRate * duration));
	const buffer = context.createBuffer(1, length, context.sampleRate);
	const samples = buffer.getChannelData(0);
	for (let index = 0; index < samples.length; index += 1) {
		samples[index] = (Math.random() * 2 - 1) * (1 - index / samples.length);
	}

	const source = context.createBufferSource();
	const filter = context.createBiquadFilter();
	const envelope = context.createGain();
	const now = context.currentTime;
	source.buffer = buffer;
	filter.type = 'lowpass';
	filter.frequency.setValueAtTime(cutoff, now);
	filter.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff * 0.22), now + duration);
	envelope.gain.setValueAtTime(0.0001, now);
	envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), now + 0.008);
	envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
	source.connect(filter);
	filter.connect(envelope);
	envelope.connect(masterGain!);
	source.start(now);
	source.stop(now + duration);
};

export const setZeusAudioMuted = (value: boolean) => {
	muted = value;
	if (!muted) getAudioContext();
	if (masterGain && audioContext) {
		masterGain.gain.setTargetAtTime(muted ? 0 : 1, audioContext.currentTime, 0.025);
	}
	if (music) {
		music.muted = muted;
		if (!muted) {
			void music.play().then(() => fadeMusicTo(musicVolume())).catch(() => undefined);
		}
	}
};

export const getZeusAudioMuted = () => muted;

export const playZeusSound = (name: ZeusSoundName, index = 0): Promise<void> | undefined => {
	if (muted) return;
	if (sfxFileByName[name]) {
		const fileName = sfxFileByName[name]!.replace(/\.wav$/, '') as SfxFileName;
		return playSfx(fileName);
	}
	const context = getAudioContext();
	if (!context || !masterGain) return;
	const now = context.currentTime;

	switch (name) {
		case 'reelSpin':
			playNoiseBurst(context, 0.09, 0.09, 1600);
			playTone(context, {
				frequency: 95,
				endFrequency: 58,
				duration: 0.09,
				volume: 0.08,
				waveform: 'square',
			});
			break;
		case 'scatterPing':
			playTone(context, {
				frequency: 880,
				endFrequency: 1320,
				duration: 0.32,
				volume: 0.13,
				waveform: 'triangle',
			});
			playTone(context, {
				frequency: 1760,
				endFrequency: 1320,
				duration: 0.22,
				when: now + 0.05,
				volume: 0.06,
				waveform: 'sine',
			});
			break;
		case 'coinShower':
			for (let index = 0; index < 10; index += 1) {
				playTone(context, {
					frequency: 880 + index * 55,
					endFrequency: 1320 + index * 35,
					duration: 0.14,
					when: now + index * 0.045,
					volume: 0.065,
					waveform: 'triangle',
				});
			}
			break;
		case 'thunder':
			playNoiseBurst(context, 0.55, 0.28, 950);
			playTone(context, {
				frequency: 72,
				endFrequency: 35,
				duration: 0.65,
				volume: 0.18,
				waveform: 'sine',
			});
			break;
		case 'suspense':
			playTone(context, {
				frequency: 110,
				endFrequency: 420,
				duration: 1.35,
				volume: 0.22,
				waveform: 'sawtooth',
			});
			break;
		case 'spin':
			playTone(context, {
				frequency: 210,
				endFrequency: 92,
				duration: 0.11,
				volume: 0.19,
				waveform: 'triangle',
			});
			break;
		case 'reelStop':
			playTone(context, {
				frequency: 122 + Math.min(index, 4) * 8,
				endFrequency: 48,
				duration: 0.085,
				volume: 0.23,
				waveform: 'sine',
			});
			break;
		case 'mysteryCharge':
			playTone(context, {
				frequency: 180,
				endFrequency: 760,
				duration: 0.38,
				volume: 0.12,
				waveform: 'sawtooth',
			});
			playTone(context, {
				frequency: 360,
				endFrequency: 980,
				duration: 0.34,
				when: now + 0.04,
				volume: 0.06,
				waveform: 'sine',
			});
			break;
		case 'mysteryReveal':
			playNoiseBurst(context, 0.2, 0.2, 5200);
			playTone(context, {
				frequency: 940,
				endFrequency: 330,
				duration: 0.2,
				volume: 0.12,
				waveform: 'square',
			});
			break;
		case 'win':
			[523.25, 659.25, 783.99].forEach((frequency, noteIndex) =>
				playTone(context, {
					frequency,
					endFrequency: frequency * 1.015,
					duration: 0.21,
					when: now + noteIndex * 0.075,
					volume: 0.1,
					waveform: 'triangle',
				}),
			);
			break;
		case 'freeSpins':
			[392, 493.88, 587.33, 783.99].forEach((frequency, noteIndex) =>
				playTone(context, {
					frequency,
					endFrequency: frequency * 1.02,
					duration: 0.31,
					when: now + noteIndex * 0.12,
					volume: 0.12,
					waveform: 'triangle',
				}),
			);
			playTone(context, {
				frequency: 196,
				endFrequency: 294,
				duration: 0.55,
				volume: 0.08,
				waveform: 'sine',
			});
			break;
	}
};
