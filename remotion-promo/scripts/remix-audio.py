import json
import subprocess
import wave
from pathlib import Path

import numpy as np

# Reuse beat/sfx builders from generate-audio.py
from pathlib import Path as _P
import importlib.util

spec = importlib.util.spec_from_file_location("gen_audio", r"D:\KETEKNOWIRAAN PROJECT\remotion-promo\scripts\generate-audio.py")
gen_audio = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gen_audio)

SCRATCH_DIR = Path(r"C:\Users\smp2r\.gemini\antigravity\brain\39075213-1b52-4bfb-992d-b07d1c498da5\scratch\vo4m")
AUDIO_OUT = Path(r"D:\KETEKNOWIRAAN PROJECT\remotion-promo\public\audio\soundtrack_4m.wav")
TIMELINE_OUT = Path(r"D:\KETEKNOWIRAAN PROJECT\remotion-promo\src\timelineData.json")

TOTAL_SEC = 240.0
FPS = 30
SR = 44100

CHAPTER_DURS = {
    "ch1_intro": 20.0,
    "ch2_catalog": 39.5,
    "ch3_booking": 40.0,
    "ch4_jadwal": 30.0,
    "ch5_qris_voucher": 25.0,
    "ch6_pesanan_syarat": 23.0,
    "ch7_rute_admin": 35.5,
    "ch8_outro": 27.0,
}

def main() -> None:
    n = int(round(TOTAL_SEC * SR))
    vo_buf = np.zeros(n, dtype=np.float64)
    speech_mask = np.zeros(n, dtype=np.float64)
    vo_events = []
    chapters_out = []

    line_idx = 0
    ch_start = 0.0
    for ch in gen_audio.CHAPTERS:
        ch_id = ch["id"]
        ch_dur = CHAPTER_DURS[ch_id]
        chapters_out.append({
            "id": ch_id,
            "startFrame": int(round(ch_start * FPS)),
            "durationInFrames": int(round(ch_dur * FPS)),
        })

        # First measure all lines in chapter
        decoded = []
        for _, voice, _, _, text in ch["lines"]:
            line_idx += 1
            mp3_path = SCRATCH_DIR / f"line_{line_idx:02d}.mp3"
            samples = gen_audio.decode_mp3(mp3_path)
            decoded.append((voice, text, samples))

        total_speech = sum(len(s) / SR for _, _, s in decoded)
        spare = max(0.2, ch_dur - total_speech)
        lead = min(0.45, spare * 0.3)
        gap = (spare - lead) / max(1, len(decoded))

        cur_t = ch_start + lead
        for voice, text, samples in decoded:
            dur_s = len(samples) / SR
            s_idx = int(round(cur_t * SR))
            e_idx = min(n, s_idx + len(samples))
            if s_idx < n:
                vo_buf[s_idx:e_idx] += samples[: e_idx - s_idx] * 0.96
                speech_mask[s_idx:e_idx] = 1.0
            speaker = "Gadis" if "Gadis" in voice else "Ardi"
            vo_events.append({
                "chapter": ch_id,
                "speaker": speaker,
                "startSec": round(cur_t, 2),
                "endSec": round(cur_t + dur_s, 2),
                "text": text,
            })
            print(f"  [{ch_id} | {speaker}] {cur_t:6.2f}s -> {cur_t + dur_s:6.2f}s")
            cur_t += dur_s + gap

        ch_start += ch_dur

    assert abs(ch_start - TOTAL_SEC) < 1e-6, f"Total {ch_start} != {TOTAL_SEC}"

    bgm = gen_audio.build_energetic_beat(TOTAL_SEC)
    for c_item in chapters_out[1:]:
        gen_audio.add_whoosh_pop(bgm, c_item["startFrame"] / FPS)

    win = int(0.18 * SR)
    smooth_speech = np.convolve(speech_mask, np.ones(win) / win, mode="same")
    duck = 0.95 - 0.60 * np.clip(smooth_speech * 1.4, 0.0, 1.0)
    mix = bgm * duck + vo_buf

    fade_in = int(0.4 * SR)
    fade_out = int(1.5 * SR)
    mix[:fade_in] *= np.linspace(0.0, 1.0, fade_in)
    mix[-fade_out:] *= np.linspace(1.0, 0.0, fade_out)
    mix = np.tanh(mix * 1.05) * 0.94

    pcm = np.clip(mix * 32767.0, -32767, 32767).astype(np.int16)
    with wave.open(str(AUDIO_OUT), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())

    timeline = {
        "fps": FPS,
        "durationInFrames": int(round(TOTAL_SEC * FPS)),
        "chapters": chapters_out,
        "captions": vo_events,
    }
    TIMELINE_OUT.write_text(json.dumps(timeline, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Remixed zero-overlap 240.00s audio -> {AUDIO_OUT}")


if __name__ == "__main__":
    main()
