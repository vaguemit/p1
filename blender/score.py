"""Render original seamless scene cues for the Web Audio score. Requires numpy and ffmpeg."""
from pathlib import Path
import subprocess
import numpy as np

RATE = 44100
# Root (MIDI), tempo, bass steps, chord colour, pulse subdivision, bell pattern.
# The last two cues share the same room geometry, with a resolution to major.
CUES = {
    "home": (50, 64, [0,-5,-2,-7,-4,-5,-2,-5], [0,7,12,16,21], 0, [2,4,3,1,3,2]),
    "earth": (50, 112, [0,0,-2,-5,0,3,-5,-2], [0,7,12,15,19], 2, [1,2,4,3,2,1,3]),
    "launch": (44, 96, [0,0,3,5,-2,0,5,7], [0,7,12,15,22], 4, [1,2,1,3,4,2,4,3]),
    "orbit": (48, 60, [0,5,-2,0,3,5,7,0], [0,7,14,19,22], 1, [4,2,3,1,2]),
    "wormhole": (45, 120, [0,3,6,5,0,-2,1,3], [0,7,12,14,18], 3, [1,3,2,4,3,1,4]),
    "water": (45, 72, [0,-2,0,5,0,3,-2,-5], [0,7,12,14,19], 1, [2,3,4,1,2,1]),
    "ice": (44, 56, [0,1,0,-4,3,1,-2,0], [0,7,12,15,21], 0, [4,1,3,2,4]),
    "blackhole": (38, 68, [0,0,1,0,-2,0,1,-2], [0,7,12,19,25], 1, [1,2,1,3]),
    "tesseract": (48, 88, [0,5,3,-2,0,-5,3,5], [0,7,14,19,22], 3, [3,2,1,4,2,4,1]),
    "room": (48, 64, [0,-3,-5,0,5,-5,-3,0], [0,7,12,16,19], 0, [3,4,2,1,2,4,3]),
}


def render(name, root, bpm, bass, chord, pulse, pattern):
    rng = np.random.default_rng(root * bpm + len(name))
    beat = 60 / bpm
    bars = 16 if bpm >= 88 else 8
    size = round(4 * bars * beat * RATE)
    mix = np.zeros((size, 2), np.float32)

    def note(key, start, beats, level, pan, attack, kind):
        t = np.arange(round(beats * beat * RATE)) / RATE
        env = np.minimum(t / attack, 1)
        phase = 2*np.pi * 440 * 2**((key-69)/12) * t
        if kind == "pad":
            env *= np.minimum((t[-1]-t) / (1.6*beat), 1)
            # A soft pair of beating triangle and sine voices.
            wave = np.sin(phase) + .53*np.sin(phase*1.003) - .11*np.sin(phase*3)
        elif kind == "drum":
            wave = np.sin(phase + 7*(1-np.exp(-t*44)))
            env *= np.exp(-12*t)
        else:
            wave = np.sin(phase) + .37*np.sin(2.006*phase)*np.exp(-4*t)
            wave += .14*np.sin(3.011*phase)*np.exp(-9*t)
            env *= np.exp(-5*t/t[-1])
        env *= np.clip((t[-1]-t)*60, 0, 1)
        offset = round(start*beat*RATE) % size
        signal = (wave * env * level)[:, None] * np.sqrt([1-pan,1+pan])
        n = min(size-offset,len(t))
        mix[offset:offset+n] += signal[:n]
        mix[:len(t)-n] += signal[n:]

    for bar in range(bars):
        key = root + bass[bar % 8]
        at = bar * 4
        note(key-12,at,5.4,.24,0,.68*beat,"pad")
        for i, interval in enumerate(chord[:4]):
            note(key+interval,at+.085*i,5.6,.14/(1+.28*i),(-1)**i*.48,1.34*beat,"pad")
        if pulse:
            for i in range(4*pulse):
                k = pattern[(bar+i) % len(pattern)]
                vel = .19 if i%pulse == 0 else .075
                note(key+chord[k]-12,at+i/pulse,1.65/pulse,vel,.36*np.sin(i),.012,"bell")
            if name in ("earth","launch","wormhole","water","blackhole"):
                for i in ([0,1.5,3] if name in ("earth","launch") else [0,2]):
                    note(root-15,at+i,1,.38,0,.006,"drum")
        if name != "blackhole":
            for j, pos in enumerate([.5,2.25,3] if bar%2 == 0 else [1,2.75]):
                k = pattern[(bar*3+j) % len(pattern)]
                note(key+chord[k]+(12 if name in ("ice","room") else 0),at+pos,3.8,
                     rng.uniform(.12,.22),rng.uniform(-.62,.62),.016,"bell")
    # Circular delays wrap the tail back to the downbeat.
    for delay, gain in [(.73,.22),(1.47,.14),(2.21,.07)]:
        mix += gain*np.roll(mix[:,::-1],round(delay*beat*RATE),axis=0)
    mix = np.tanh(mix)
    mix *= min(.79/np.abs(mix).max(),.155/np.sqrt(np.mean(mix**2)))
    out = Path("public/music") / (name+".mp3")
    out.parent.mkdir(exist_ok=True)
    subprocess.run(["ffmpeg","-loglevel","error","-y","-f","f32le","-ar",str(RATE),
                    "-ac","2","-i","pipe:0","-codec:a","libmp3lame","-b:a","128k",str(out)],
                   input=mix.astype("<f4").tobytes(),check=True)
    print(name,round(size/RATE,2),out.stat().st_size,flush=True)


if __name__ == "__main__":
    for cue, settings in CUES.items():
        render(cue,*settings)
