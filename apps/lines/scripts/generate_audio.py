import wave
from pathlib import Path
import numpy as np
from scipy import signal

SR = 44100
OUT = Path(__file__).resolve().parents[1] / 'public' / 'audio'
OUT.mkdir(parents=True, exist_ok=True)


def envelope(n, attack=0.003, release=0.08):
    a = max(1, int(SR * attack))
    r = max(1, int(SR * release))
    env = np.ones(n)
    env[:min(a,n)] = np.linspace(0, 1, min(a,n), endpoint=False)
    if r:
        env[max(0,n-r):] *= np.linspace(1, 0, min(r,n))
    return env


def softclip(x, drive=1.2):
    return np.tanh(drive * x) / np.tanh(drive)


def write(name, x):
    x = np.asarray(x, dtype=np.float64)
    peak = np.max(np.abs(x))
    if peak > 0:
        x = x / peak * 0.94
    pcm = np.int16(np.clip(x, -1, 1) * 32767)
    with wave.open(str(OUT / name), 'wb') as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def noise(n, seed=0):
    rng = np.random.default_rng(seed)
    return rng.uniform(-1, 1, n)

# Rapid, velvety tactile reel ticks, loop-friendly tail.
def reel_spin():
    duration = 1.8
    n = int(SR * duration)
    x = np.zeros(n)
    interval = 0.112
    for i, start in enumerate(np.arange(0.04, duration - 0.05, interval)):
        s = int(start * SR)
        ln = int(0.055 * SR)
        t = np.arange(ln) / SR
        rng = noise(ln, 100 + i)
        click = signal.butter(2, [900, 5200], btype='bandpass', fs=SR, output='sos')
        click = signal.sosfilt(click, rng)
        body = np.sin(2*np.pi*(180 - i % 3 * 9)*t) * np.exp(-t*42)
        x[s:s+ln] += (click * 0.13 + body * 0.16) * envelope(ln, 0.001, 0.045)
    write('reel_spin.wav', softclip(x))

# Tight sub-bass thud with a mechanical transient.
def reel_stop():
    dur = 0.48
    n = int(SR * dur)
    t = np.arange(n)/SR
    freq = 92 * np.exp(-t*4.2) + 48
    phase = 2*np.pi*np.cumsum(freq)/SR
    sub = np.sin(phase)*np.exp(-t*9)
    transient = noise(n, 12)*np.exp(-t*38)
    transient = signal.sosfilt(signal.butter(2, 1200, btype='lowpass', fs=SR, output='sos'), transient)
    write('reel_stop.wav', softclip(sub*0.72 + transient*0.16))

# Resonant three-part scatter bell/chime.
def scatter_land():
    dur = 1.35
    n = int(SR*dur)
    t = np.arange(n)/SR
    x = np.zeros(n)
    for f, delay, amp in [(880,0,.30),(1320,.055,.22),(1760,.11,.13),(660,.025,.12)]:
        s=int(delay*SR)
        tt=t[:n-s]
        tone=(np.sin(2*np.pi*f*tt)+.25*np.sin(2*np.pi*f*2.003*tt))*np.exp(-tt*2.8)*amp
        x[s:] += tone
    write('scatter_land.wav', softclip(x))

# Rising electrical charge followed by a thunder-like impact.
def mystery_reveal():
    dur = 1.9
    n=int(SR*dur); t=np.arange(n)/SR
    charge_t=t[t<1.12]
    chirp=92+700*(charge_t/1.12)**1.5
    charge=np.sin(2*np.pi*np.cumsum(chirp)/SR)*np.sin(np.pi*np.clip(charge_t/1.12,0,1))
    rng=noise(len(charge_t),24)
    charge=(charge*.22 + signal.sosfilt(signal.butter(2,[1600,7600],btype='bandpass',fs=SR,output='sos'),rng)*.09)
    x=np.zeros(n); x[:len(charge)]=charge
    s=int(1.08*SR); tt=t[s:] 
    snap=noise(n-s,55)*np.exp(-tt*18)
    snap=signal.sosfilt(signal.butter(2,1900,btype='lowpass',fs=SR,output='sos'),snap)
    boom=np.sin(2*np.pi*(58*np.exp(-tt*2)+43)*tt)*np.exp(-tt*5)
    x[s:] += snap*.48 + boom*.50
    write('mystery_reveal.wav', softclip(x,1.45))

# Bright metallic coin arpeggio/fanfare.
def win_fanfare():
    dur=2.05; n=int(SR*dur); t=np.arange(n)/SR; x=np.zeros(n)
    notes=[523.25,659.25,783.99,1046.5,1318.51]
    for i,f in enumerate(notes):
        s=int((.12+i*.19)*SR); tt=t[s:]
        ring=(np.sin(2*np.pi*f*tt)+.38*np.sin(2*np.pi*f*2.01*tt)+.18*np.sin(2*np.pi*f*3.97*tt))*np.exp(-tt*3.2)*.20
        x[s:] += ring
    # final coin shimmer
    s=int(1.05*SR); tt=t[s:]
    shimmer=np.zeros(len(tt))
    for f in [1568,2093,2637]:
        shimmer += np.sin(2*np.pi*f*tt)*np.exp(-tt*4)*.07
    x[s:] += shimmer
    write('win_fanfare.wav', softclip(x,1.35))

reel_spin(); reel_stop(); scatter_land(); mystery_reveal(); win_fanfare()
print('Generated:', ', '.join(p.name for p in sorted(OUT.glob('*.wav'))))
