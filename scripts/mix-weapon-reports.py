"""Mix the Among The City weapon reports from local recordings and effects.
Pass the Prepared SFX Library directory (WAV files anywhere below it) and
an empty output directory. Requires Python 3.9+, NumPy and FFmpeg.
See docs/weapon-audio.md for the source, licence and atc-heavy command.
"""
import os
import subprocess
import sys
from pathlib import Path
import numpy as np

SR = 48000
# Close transient / near mic / returning pressure. Times refer to the uncut
# stereo recordings, in ms. Each pair marks two separate takes.
# The mics do not have a common time origin. X_39 means X_39P.wav, etc.
# Rate, body pitch, weight, decay in seconds, presence, distance to early return.
TAKES = {
    's30':         ('G_31', (  310,  3501), 'C_31', (  338,  4401), 'B_16', (  607,  5972), 1.03, 1.08, 0.75, 0.066, 1.10, 0.019),
    'awp':         ('M_21', ( 1033,  5019), 'M_26', ( 1137,  6104), 'W_24', (  754,  5377), 0.84, 0.68, 1.28, 0.172, 1.10, 0.059),
    'scout':       ('T_27', (  950,  4968), 'W_24', ( 5377,   754), 'E_18', (  360,  4486), 0.98, 0.83, 1.04, 0.142, 1.13, 0.052),
    'ak47':        ('C_28', (  611,  3257), 'C_31', ( 4401,   338), 'A_34', ( 6655,  1542), 0.91, 0.82, 1.07, 0.091, 1.04, 0.024),
    'm4a1':        ('D_32', (  703,  5647), 'D_24', (  548,  3910), 'I_17', (  603,  6844), 0.98, 0.93, 0.93, 0.082, 1.21, 0.021),
    'aug':         ('U_14', ( 6755, 10210), 'D_24', ( 3910,   548), 'F_41', ( 4807,   438), 1.07, 0.96, 0.87, 0.079, 1.20, 0.029),
    'sg552':       ('C_28', ( 3257,  9156), 'I_17', ( 6844,   603), 'H_16', (  606,  4117), 1.02, 0.87, 0.98, 0.083, 1.14, 0.026),
    'm3':          ('N_30', ( 1696,  4961), 'N_26', (  786,  4574), 'H_16', ( 4117,   606), 0.85, 0.72, 1.26, 0.144, 0.93, 0.042),
    'xm1014':      ('O_21', (  431,  3465), 'O_17', (  693,  3708), 'K_17', (  907,  7057), 0.97, 0.81, 1.13, 0.119, 1.02, 0.037),
    'deserteagle': ('V_27', (  805,  6218), 'V_22', (  673,  5506), 'B_16', ( 5972,   607), 0.88, 0.75, 1.20, 0.124, 1.02, 0.034),
    'glock18':     ('F_47', (  334,  4409), 'B_16', (  607,  5972), 'A_34', ( 1542,  6655), 1.07, 1.04, 0.78, 0.074, 1.19, 0.023),
    'fiveseven':   ('A_42', ( 5001,   941), 'F_41', (  438,  4807), 'S_11', (  600,  4913), 1.12, 1.11, 0.79, 0.077, 1.24, 0.027),
    'mac10':       ('P_30', (  968,  8242), 'D_24', (  548,  3910), 'F_41', (  438,  4807), 1.12, 1.17, 0.73, 0.055, 1.16, 0.017),
    'ump45':       ('G_31', ( 6727,   310), 'M_26', ( 6104,  1137), 'I_17', ( 6844,   603), 0.94, 0.94, 0.92, 0.078, 0.98, 0.029),
    'p90':         ('P_30', ( 4387, 11421), 'C_31', (  338,  4401), 'S_11', ( 4913,   600), 1.18, 1.19, 0.73, 0.061, 1.23, 0.018),
    'g3sg1':       ('E_25', ( 4030,   523), 'E_18', ( 4486,   360), 'W_24', (  754,  5377), 0.95, 0.88, 1.09, 0.118, 1.10, 0.039),
    'm249':        ('D_32', ( 5647,   703), 'H_16', ( 4117,   606), 'C_31', (  338,  4401), 0.90, 0.80, 1.11, 0.084, 1.00, 0.027),
}


def sample(inputs, name, onset, t, rate):
    pcm = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-threads', '1', '-ss', str(onset / 1000 - .012),
        '-i', str(inputs[name]), '-t', '1.65', '-ar', str(SR), '-ac', '2', '-f', 'f32le', '-'])
    signal = np.frombuffer(pcm, '<f4').reshape(-1, 2)
    start = np.flatnonzero(abs(signal[:1100]).max(axis=1) > .18*abs(signal[:1100]).max())[0]
    return np.stack([np.interp(start + t*SR*rate, np.arange(len(c)), c, left=0, right=0)
                     for c in signal.T], axis=1)


def band(a, lo, hi):
    # Zero pad to keep the attack from wrapping into the tail.
    n = len(a) + SR//4
    freq = np.fft.rfftfreq(n, 1/SR)
    weight = (1+(lo/np.maximum(freq, .1))**6)**-.5 * (1+(freq/hi)**6)**-.5
    return np.fft.irfft(np.fft.rfft(a, n, axis=0)*weight[:, None], n, axis=0)[:len(a)]


def stereo(a, width):
    mid = a.mean(axis=1, keepdims=True)
    return mid+(a-mid)*width


def align(a, ms, target):
    return a * (target / np.sqrt(np.mean(a[:round(SR*ms*.001)]**2)+1e-10))


def mix_p12(inputs, take):
    """Keep the P12's metallic edge inside the report, ahead of the room return."""
    root = Path(__file__).resolve().parents[1]
    bank = root / 'public/assets/sounds'
    t = np.arange(round(.58 * SR)) / SR
    ms = t[:, None] * 1000

    def effect(path, offset, rate, delay=0):
        pcm = subprocess.check_output([
            'ffmpeg', '-v', 'error', '-threads', '1', '-i', str(path),
            '-ar', str(SR), '-ac', '2', '-f', 'f32le', '-'])
        audio = np.frombuffer(pcm, '<f4').reshape(-1, 2)
        index = (t - delay) * SR * rate + offset * SR
        return np.stack([np.interp(index, np.arange(len(c)), c, left=0, right=0)
                         for c in audio.T], axis=1)

    def envelope(decay, hold):
        return np.exp(-np.maximum(0, ms - hold) / decay)

    def layer(audio, lo, hi, width, level, window, decay, hold):
        signal = stereo(band(audio, lo, hi), width)
        return align(signal, window, level) * envelope(decay, hold)

    attack = sample(inputs, 'F_47', (334, 4409)[take], t - .001, .91)
    snap = sample(inputs, 'V_27', (805, 6218)[take], t - .001, 1.19)
    low = sample(inputs, 'O_17', (693, 3708)[take], t - .001, 1.28)
    distant = sample(inputs, 'B_16', (607, 5972)[take], t - .001, 1.07)
    # Two half-second excerpts of the original Sound recording.
    hit = effect(root / 'local-assets/p12/p12-sound.flac', .02 + .5 * take, .81 + take * .01)
    body = effect(bank / 'p12_fire.mp3', 0, 1.36 + take * .023)
    click = effect(bank / 'p12_ready.mp3', .304, .87 + take * .038, .041)
    core = layer(attack, 470, 10400, .24, .229, 9, 24, 7)
    core += layer(snap, 2500, 14000, .24, .19, 11, 24, 8)
    core += layer(hit, 295, 10900, .33, .15, 36, 47, 37)
    core += layer(body, 115, 4200, .21, .115, 44, 37, 30)
    core += layer(click, 1100, 10500, .55, .033, 81, 31, 53)
    core += align(band(low[:, :1], 75, 215), 36, .144) * envelope(47, 20)

    rng = np.random.default_rng(413 + take)
    kernel = rng.normal(size=core.shape) * np.minimum(1, ms / 9) * np.exp(-t[:, None] / .092)
    size = 2 * len(t)
    direct = np.fft.rfft(core * envelope(16, 6), size, axis=0)
    returns = np.fft.rfft(stereo(kernel, .68), size, axis=0)
    tail = np.fft.irfft(direct * returns, size, axis=0)[:len(t)]
    bloom = (align(band(tail, 120, 515), 70, .063) +
             align(band(tail, 550, 2580), 70, .061) +
             align(band(tail, 2600, 10600), 60, .041))
    field = stereo(band(distant, 150, 5940), .63)
    field *= np.interp(t, [0, .041, .069, .147, .38], [0, 0, 1, 1, 0])[:, None]
    signal = core + bloom + align(field, 200, .032) * envelope(80, 115)
    audio = .726 * np.tanh(band(signal, 62, 16200) * 1.93)
    return audio * np.interp(t, [0, .00048, .47, .579], [0, 1, 1, 0])[:, None]


def mix(inputs, idx, take, close, ctime, near, ntime, far, ftime, rate, pitch, weight, decay, presence, delay):
    t = np.arange(round(SR*(decay*6.2+.22))) / SR
    rng = np.random.default_rng(23+idx+take*57)
    ctime, ntime, ftime = ctime[take], ntime[take], ftime[take]
    attack = sample(inputs, close, ctime, t-.0008, rate)
    core = sample(inputs, near, ntime, t-.0023, pitch)
    room = sample(inputs, far, ftime, t+(.095/pitch-delay), pitch)
    # A bright, narrow leading edge and the broader, slightly later mic.
    snap = stereo(band(attack, 1300, 14500), .24)
    bark = stereo(band(attack, 300, 3400), .32)
    impact = stereo(band(core, 175, 7100), .55)
    direct = (align(snap, 10, .241*presence)+align(bark, 10, .190))*np.exp(-t[:, None]/.036)
    direct += align(impact, 32, .117)*np.exp(-t[:, None]/.064)
    # Carry the low band in phase even on mono speakers. The side channels
    # of the low-frequency mic pair can have opposite polarity.
    bass, times = ('O_17', (693, 3708)) if idx % 2 else ('N_26', (786, 4574))
    pressure = sample(inputs, bass, times[take], t - .0014, pitch)
    low = band(pressure[:, 0:1], 55, 228)
    direct += align(low, 52, .151*weight) * np.exp(-t[:, None]/(.056+decay*.5))
    # Fill the gap between the pressure wave and distant reflections with
    # short, dense reflections of the actual recording. The game places
    # longer echoes independently according to nearby walls.
    kernel = rng.normal(size=(len(t), 2))*np.minimum(1, t/.004)[:, None]*np.exp(-t[:, None]/decay)
    kernel = stereo(kernel, .67)
    excitation = direct*np.exp(-t[:, None]/.023)
    diffuse = np.fft.irfft(np.fft.rfft(excitation, 2*len(t), axis=0)*
                           np.fft.rfft(kernel, 2*len(t), axis=0), axis=0)[:len(t)]
    diffuse = (align(band(diffuse, 70, 260), 70, .048*weight)+
               align(band(diffuse, 215, 1410), 70, .062)+
               align(band(diffuse, 1500, 7400), 70, .035*presence))
    echo = stereo(band(room, 95, 7750), .75)
    gate = np.interp(t, [0, delay*.49, delay*.82, .33, .50], [0, 0, 1, 1, 0])
    natural = align(echo*gate[:, None], 165, .080)*np.exp(-t[:, None]/(2.4*decay))
    field = stereo(band(attack, 130, 8700), .69)
    lower = np.interp(t, [0, .02, .055, .34, .61], [0, 0, 1, 1, 0])
    natural += align(field*lower[:, None], 190, .068) * np.exp(-t[:, None]/(2.5*decay))
    signal = band(direct+diffuse+natural, 43, 16300)
    signal = np.tanh(signal*1.78)*.67
    return signal*np.interp(t, [0, .00061, t[-1]-.061, t[-1]], [0, 1, 1, 0])[:, None]


if __name__ == '__main__':
    if not os.getenv('ATC_HEAVY_SLOT'):
        raise SystemExit('Run with atc-heavy')
    if len(sys.argv) < 3 or sys.argv[3:] not in ([], ['--only-p12']):
        raise SystemExit('Expected source directory, output directory and optional --only-p12')
    only_p12 = '--only-p12' in sys.argv[3:]
    inputs = {p.stem.removesuffix('P'): p for p in Path(sys.argv[1]).rglob('*.wav')
              if not p.name.startswith('._')}
    required = {'F_47', 'V_27', 'O_17', 'B_16'}
    if not only_p12:
        required.update(key for row in TAKES.values() for key in row[0:6:2])
    if required - inputs.keys():
        raise SystemExit(f'Missing recordings: {sorted(required - inputs.keys())}')
    dest = Path(sys.argv[2])
    dest.mkdir(exist_ok=True, parents=True)
    # Preserve the other recordings' indices, used for their seeds and bass layers.
    names = ['p12'] if only_p12 else ['p12', *TAKES]
    for i, name in enumerate(names):
        for take, suffix in enumerate(('', '_b')):
            arr = mix_p12(inputs, take) if name == 'p12' else mix(inputs, i, take, *TAKES[name])
            path = dest / ('atc_' + name + suffix + '.mp3')
            subprocess.run(['ffmpeg', '-v', 'error', '-threads', '1', '-f', 'f32le',
                            '-ac', '2', '-ar', str(SR), '-i', '-', '-codec:a', 'libmp3lame',
                            '-q:a', '2', '-n', str(path)],
                           input=arr.astype('<f4').tobytes(), check=True)
