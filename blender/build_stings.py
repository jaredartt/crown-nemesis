"""The two short sounds a match ends on, made of recordings from Kenney's RPG Audio (CC0, in blender/kit/sounds)
and a few tones of our own.

    blender --background --factory-startup --python blender/build_stings.py
"""
import os

import aud
import numpy as np

RATE = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'audio', 'sfx')
rng = np.random.default_rng(7)


def recording(name):
    sound = aud.Sound.file(os.path.join(HERE, 'kit', 'sounds', name + '.ogg'))
    rate = sound.specs[0]
    data = sound.data().mean(axis=1)
    if rate != RATE:
        data = np.interp(np.arange(0, len(data), rate / RATE), np.arange(len(data)), data)
    return data / max(1e-6, np.abs(data).max())


def pitched(data, pitch):
    return np.interp(np.arange(0, len(data) - 1, pitch), np.arange(len(data)), data)


def lay(mix, at, data, volume):
    start = int(at * RATE)
    piece = data[: len(mix) - start]
    mix[start : start + len(piece)] += piece * volume


def seconds(length):
    return np.arange(int(length * RATE)) / RATE


def lowpass(data, cutoff):
    spectrum = np.fft.rfft(data)
    spectrum *= 1 / (1 + (np.fft.rfftfreq(len(data), 1 / RATE) / cutoff) ** 4)
    return np.fft.irfft(spectrum, len(data))


def boom(length, high, low):
    """A deep blow that sinks as it dies."""
    t = seconds(length)
    pitch = low + (high - low) * np.exp(-t * 7)
    return np.sin(2 * np.pi * np.cumsum(pitch) / RATE) * np.exp(-t * 3.4) * np.minimum(1, t / 0.004)


def bell(freq, length):
    t = seconds(length)
    tone = sum(a * np.sin(2 * np.pi * freq * k * t) * np.exp(-t * d) for k, a, d in ((1, 1, 2.6), (2.0, 0.4, 3.8), (3.01, 0.16, 5.5), (4.2, 0.07, 8)))
    return tone * np.minimum(1, t / 0.006)


def horn(freq, length):
    """Two soft voices a hair apart, swelling in like brass."""
    t = seconds(length)
    tone = sum(np.sin(2 * np.pi * freq * d * k * t) / k ** 1.5 for d in (0.997, 1.003) for k in range(1, 8))
    return tone * np.minimum(1, t / 0.07) * np.exp(-np.maximum(0, t - 0.55) * 3.2) / 2


def room(mix, wet):
    """A stone hall round it all, a little different in each ear."""
    t = seconds(1.1)
    ears = []
    for _ in range(2):
        tail = lowpass(rng.standard_normal(len(t)) * np.exp(-t / 0.3), 4200)
        tail /= np.sqrt((tail ** 2).sum())
        size = len(mix) + len(tail)
        echo = np.fft.irfft(np.fft.rfft(mix, size) * np.fft.rfft(tail, size), size)[: len(mix)]
        ears.append(mix + echo * wet)
    return np.stack(ears, axis=1)


def save(name, mix, wet):
    stereo = room(mix, wet)
    fade = int(0.35 * RATE)
    stereo[-fade:] *= np.linspace(1, 0, fade)[:, None]
    stereo *= 0.85 / np.abs(stereo).max()
    path = os.path.join(OUT, name + '.mp3')
    aud.Sound.buffer(np.ascontiguousarray(stereo, dtype=np.float32), RATE).write(
        path, rate=RATE, channels=2, format=aud.FORMAT_S16, container=aud.CONTAINER_MP3, codec=aud.CODEC_MP3, bitrate=128000)
    print('WROTE', path)


def lost():
    """Something great coming down: a slam, the crack of it, rubble falling and a low rumble after."""
    mix = np.zeros(int(2.1 * RATE))
    lay(mix, 0.0, pitched(recording('doorClose_4'), 0.5), 0.9)
    lay(mix, 0.0, boom(1.6, 110, 34), 1.0)
    lay(mix, 0.02, pitched(recording('metalPot1'), 0.42), 0.45)
    lay(mix, 0.09, pitched(recording('chop'), 0.5), 0.8)
    for i in range(14):
        stone = recording(('chop', 'doorClose_1', 'dropLeather')[i % 3])
        lay(mix, 0.16 + i * 0.062 + rng.uniform(0, 0.03), pitched(stone, rng.uniform(0.45, 1.05)), 0.5 * (1 - i / 17))
    t = seconds(1.8)
    rumble = lowpass(rng.standard_normal(len(t)), 140)
    lay(mix, 0.05, rumble / np.abs(rumble).max() * np.exp(-t * 2.1) * np.minimum(1, t / 0.08), 0.6)
    lay(mix, 0.12, horn(73.42, 1.6), 0.22)  # D, and the minor third above it
    lay(mix, 0.12, horn(87.31, 1.6), 0.16)
    save('lose', mix, 0.34)


def won():
    """A blade drawn, a drum, then horns and bells climbing a major chord."""
    mix = np.zeros(int(2.1 * RATE))
    lay(mix, 0.0, pitched(recording('drawKnife2'), 0.85), 0.55)
    lay(mix, 0.02, boom(0.9, 130, 62), 0.6)
    for freq in (146.83, 220.0, 293.66):
        lay(mix, 0.06, horn(freq, 1.7), 0.16)
    lay(mix, 0.3, horn(369.99, 1.4), 0.12)
    for i, freq in enumerate((587.33, 739.99, 880.0, 1174.66)):
        lay(mix, 0.1 + i * 0.11, bell(freq, 1.5), 0.2)
    lay(mix, 0.46, recording('handleCoins'), 0.2)
    save('win', mix, 0.3)


lost()
won()
