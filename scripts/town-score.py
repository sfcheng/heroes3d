"""Render the five original circular town scores. Offline only: numpy, scipy and ffmpeg."""
from pathlib import Path
import subprocess
import numpy as np
from scipy import signal

RATE = 32000
OUT = Path(__file__).resolve().parents[1] / 'public' / 'music'
OUT.mkdir(parents=True, exist_ok=True)
# Key, mode, bpm, beats, instrument, harmony, and sixteen bars of melody.
# A dot sustains the previous note. A dash leaves space.
SCORES = {
    'haven': (50, [0,2,4,5,7,9,11], 78, 4, 'horn',
        '04531450 53041254',
        '4..6 7... 9.87 5... 2.45 7.64 3.21 0... 57.9 8.75 4... -234 5.72 3..5 42.1 4...'),
    'inferno': (40, [0,1,3,5,7,8,10], 68, 4, 'brass',
        '01056010 35106510',
        '0... --41 0... 5.43 2... 1.0. --12 0... 3..4 5... 8.74 7... 6.54 3.21 1..4 0...'),
    'sylvan': (55, [0,2,4,7,9], 72, 3, 'flute',
        '03120312 41031420',
        '2.3 4.. 32. 1.. -12 3.2 1.0 1.. 4.5 4.. 3.2 1.2 01. 2.3 21. 0..'),
    'necropolis': (45, [0,2,3,5,7,8,11], 62, 3, 'organ',
        '05341040 25310541',
        '4.. 5.. 3.. 2.1 3.. 2.. 1.6 7.. -72 5.. 4.3 1.. 2.. 3.2 1.6 1..'),
    'academy': (50, [0,1,4,5,7,8,10], 88, 4, 'flute',
        '01043010 35603140',
        '4.54 32.1 2.34 1... 3..4 5.67 8654 2... -234 57.5 4.31 2..0 3.42 1.23 41.2 0...'),
}
def score(name, data):
    key, scale, tempo, meter, lead, progression, tune = data
    rng = np.random.default_rng(key + tempo)
    beat = 60 / tempo
    frames = round(16 * beat * meter * RATE)
    mix = np.zeros((2,frames))
    def pitch(n):
        octaves, step = divmod(n,len(scale))
        return key + scale[step] + 12*octaves
    def add(st, sound, pan):
        offset = round(st * beat * RATE) % frames
        wave = np.array([[np.sqrt(1-pan)],[np.sqrt(1+pan)]]) * sound
        k = min(len(sound),frames-offset)
        mix[:,offset:offset+k] += wave[:,:k]
        mix[:,:len(sound)-k] += wave[:,k:]
    def voice(inst, midi, start, length, amp, pan):
        hz = 440 * 2**((midi-69)/12)
        attack, release, harmonics = {
            'bow': (.36,.71,[1,.45,.34,.24,.14,.09,.06,.04,.02]),
            'organ': (.16,.6,[1,.37,.042,.21,.027,.015,.01,.048]),
            'horn': (.23,.42,[1,.64,.28,.13,.041,.025]),
            'brass': (.31,.63,[.9,.86,.68,.39,.32,.18,.14,.1,.05]),
            'flute': (.095,.27,[1,.17,.094,.023]),
            'harp': (.007,1.16,[1,.55,.15,.24,.06,.068]),
            'lute': (.005,.51,[1,.5,.39,.15,.21,.08,.066,.04]),
            'bell': (.009,2.83,[1,.61,.31,.12,.027]),
        }[inst]
        pluck = inst in ('lute','harp','bell')
        duration = length*beat
        t = np.arange(round((duration+release)*RATE))/RATE
        y = np.zeros_like(t)
        for layer in range(3 if inst=='bow' else 1):
            freq = hz*(1+(.0028*(layer-1) if inst=='bow' else 0))
            phase = t*freq
            if not pluck and inst!='organ':
                phase += freq*.00015*np.sin(t*rng.uniform(27,34)+rng.uniform(0,6))*np.minimum(1,t*2)
                phase -= freq*.002*np.exp(-t*18)
            for k, magnitude in enumerate(harmonics,1):
                partial = [1,2.002,2.713,4.12,5.37][k-1] if inst=='bell' else k
                if partial*hz>13000:
                    continue
                line = np.sin(2*np.pi*phase*partial+rng.uniform(0,6.28))
                if pluck:
                    line *= np.exp(-t*(.52 if inst=='bell' else 1.57)*(.76+.35*k))
                elif k>1 and inst!='organ':
                    line *= .44+.56*np.sin(np.pi*t/(duration+release))
                y += magnitude*line
        if inst=='bow':
            y *= .56
        if inst=='flute' or pluck:
            air = signal.sosfilt(signal.butter(2,[1300,5000],btype='bandpass',fs=RATE,output='sos'),rng.normal(size=t.size))
            y += air*(.044 if not pluck else .2*np.exp(-80*t))
        env = (1-np.exp(-t*3/attack)) * (.5+.5*np.cos(np.pi*np.clip((t-duration)/release,0,1)))
        if not pluck:
            env *= .76-.24*np.cos(2*np.pi*t/(duration+release))
        add(start,y*env*amp*rng.uniform(.93,1.05),pan)

    for bar, (ch, notes) in enumerate(zip(progression.replace(' ',''),tune.split())):
        start = bar*meter
        degree = int(ch)
        root = pitch(degree) - (12 if degree>3 else 0)
        chord = [root,root+7 if name=='sylvan' else root+pitch(degree+4)-pitch(degree),
                 root+12,root+pitch(degree+2)-pitch(degree)+12]
        if name=='sylvan':
            chord = [root,root+7,root+12,root+(15 if degree in (1,2,4) else 16)]
        for i,n in enumerate(chord):
            voice('organ' if name=='necropolis' else 'bow',n,start+.049*i,meter-.07,
                  [.41,.22,.17,.132][i],[.04,-.47,.54,-.23][i])
        if name in ('haven','sylvan','academy'):
            pattern = [0,1,3,2,1,2] if meter==3 else [0,1,2,3,1,3,2,1]
            for j,idx in enumerate(pattern):
                if j%2 and (bar%4==3 or name=='haven' and bar<8):
                    continue
                voice('lute' if name=='academy' else 'harp',chord[idx]+(12 if j%3==0 else 0),
                      start+j*.5+rng.uniform(-.015,.015),.51,.26 if j%2 else .34,.43)
        if name in ('inferno','academy'):
            for j in ([0,2.5] if name=='inferno' else [0,1.5,2,3.5]):
                t=np.arange(int(RATE*.95))/RATE
                pulse=np.sin(2*np.pi*(t*(58 if j==0 else 79)-.94*np.exp(-t*37)))
                stroke=pulse*np.exp(-t*6)+.13*rng.normal(size=t.size)*np.exp(-t*34)
                add(start+j,stroke*(.57 if j==0 else .27),-.19)
        if bar%4==0 and name in ('necropolis','haven','sylvan'):
            voice('bell',root+24,start+.14,2,.12,.57)
        for j,symbol in enumerate(notes):
            if not symbol.isdigit():
                continue
            length=1
            while j+length<len(notes) and notes[j+length]=='.':
                length+=1
            midi = pitch(int(symbol))+(0 if lead=='horn' else 12)
            voice(lead,midi,start+j,length-.13,.44 if lead=='flute' else .35,-.13)
            if name=='academy' and j==2:
                voice('lute',midi+1,start+j-.12,.1,.14,-.38)
            if name=='necropolis' or bar%4==2:
                voice('bow',midi-12,start+j+.03,length,.18,.32)
    # Periodic convolution keeps the reverb tail and the ensemble continuous at the loop seam.
    for ch in range(2):
        t=np.arange(3*RATE)/RATE
        impulse=rng.normal(size=t.size)*np.exp(-t*(1.83 if name=='necropolis' else 2.6))
        impulse[:int(.03*RATE)]=0
        impulse=signal.sosfilt(signal.butter(2,5000,fs=RATE,output='sos'),impulse)
        impulse/=np.linalg.norm(impulse)
        room=signal.fftconvolve(mix[ch],impulse)
        room[:len(room)-frames]+=room[frames:]
        mix[ch]+=.38*room[:frames]
        mix[ch]+=.13*np.roll(mix[ch],round(beat*RATE*(.75+ch*.25)))
    mix=np.tanh(mix*.16/np.std(mix))
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(RATE),'-ac','2','-i','pipe:0','-ar','44100',
                    '-b:a','128k',str(OUT/(name+'.mp3'))],input=mix.T.astype('<f4').tobytes(),check=True)
    print(name,round(frames/RATE,2),flush=True)

if __name__ == '__main__':
    for name,data in SCORES.items():
        score(name,data)
