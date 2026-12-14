import asyncio
import json
import subprocess
import wave
from pathlib import Path

import edge_tts
import numpy as np

SCRATCH_DIR = Path(r"C:\Users\smp2r\.gemini\antigravity\brain\39075213-1b52-4bfb-992d-b07d1c498da5\scratch\vo4m_v2")
AUDIO_OUT = Path(r"D:\KETEKNOWIRAAN PROJECT\remotion-promo\public\audio\soundtrack_4m.wav")
TIMELINE_OUT = Path(r"D:\KETEKNOWIRAAN PROJECT\remotion-promo\src\timelineData.json")

TOTAL_SEC = 240.0
FPS = 30
SR = 44100

CHAPTERS = [
    {
        "id": "ch1_intro",
        "dur": 20.0,
        "lines": [
            ("id-ID-GadisNeural", "+14%", "+6Hz", "Horas teman-teman! Lagi rencana liburan ke Danau Toba, tapi bingung cari sewa motor atau mobil yang jujur dan gak ribet?"),
            ("id-ID-ArdiNeural", "+13%", "+4Hz", "Pas banget! Kenalan yuk sama Tao Toba Mobility! Pesannya lewat website aja, harganya jelas dari awal, dan KTP aslimu gak ditahan!"),
        ],
    },
    {
        "id": "ch2_catalog",
        "dur": 39.5,
        "lines": [
            ("id-ID-GadisNeural", "+12%", "+5Hz", "Nah, sekarang kita buka langsung website resminya di tao-toba-mobility.vercel.app. Ini halaman depan buat pilih kendaraan!"),
            ("id-ID-ArdiNeural", "+12%", "+4Hz", "Gampang banget pakainya! Kamu tinggal pilih mau naik motor matic seratus ribu per hari, atau mobil keluarga buat tujuh orang!"),
            ("id-ID-GadisNeural", "+13%", "+5Hz", "Lihat nih, kalau pilih mobil keluarga, kamu bisa pilih bawa sendiri atau sekalian pakai sopir lokal. Pilih harinya, total biayanya langsung muncul!"),
            ("id-ID-ArdiNeural", "+11%", "+3Hz", "Kalau mau lihat info lengkap motornya—kayak helm, jas hujan, sampai rute yang cocok—tinggal klik tombol Detail. Semuanya jelas banget!"),
        ],
    },
    {
        "id": "ch3_booking",
        "dur": 40.0,
        "lines": [
            ("id-ID-GadisNeural", "+13%", "+5Hz", "Sekarang yuk lihat cara pesannya! Klik Pilih dan Sewa di kendaraan yang kamu suka, nanti langsung muncul formulir pemesanan!"),
            ("id-ID-ArdiNeural", "+12%", "+4Hz", "Di langkah pertama, kamu tinggal pilih tanggal, jam ambil yang bebas dua puluh empat jam, lalu klik Hitung Total buat lihat rincian harga dan uang jaminannya!"),
            ("id-ID-GadisNeural", "+12%", "+5Hz", "Nah ini bagian paling enak: kamu cukup kirim foto KTP dan SIM lewat HP aja, jadi KTP aslimu tetap kamu simpan aman di dompet selama jalan-jalan!"),
            ("id-ID-ArdiNeural", "+13%", "+4Hz", "Semua kendaraan juga dicek tujuh bagian pentingnya—mulai dari mesin, rem, ban, lampu, sampai helm SNI—jadi aman banget buat jalanan Toba!"),
        ],
    },
    {
        "id": "ch4_jadwal",
        "dur": 30.0,
        "lines": [
            ("id-ID-GadisNeural", "+13%", "+5Hz", "Takut kendaraan yang kamu mau udah dipesan orang lain? Cek aja menu Jadwal ini!"),
            ("id-ID-ArdiNeural", "+12%", "+4Hz", "Di sini kelihatan tanggal mana aja yang masih kosong, mana yang lagi dipakai, dan kapan jadwal servis rutinnya. Jadi kendaraan pasti sehat dan gak tabrakan jadwal!"),
            ("id-ID-GadisNeural", "+12%", "+5Hz", "Kamu juga bebas pilih enam titik ketemuan yang strategis, mulai dari Pelabuhan Ajibata, Tigaraja, Tomok, Tuktuk, Pangururan, sampai Balige!"),
        ],
    },
    {
        "id": "ch5_qris_voucher",
        "dur": 25.0,
        "lines": [
            ("id-ID-ArdiNeural", "+13%", "+5Hz", "Soal bayar juga super praktis! Tinggal scan QRIS pakai GoPay, OVO, DANA, atau m-Banking apapun, nominalnya udah otomatis terisi!"),
            ("id-ID-GadisNeural", "+13%", "+6Hz", "Kamu bisa bayar lunas langsung atau DP setengahnya dulu buat ngunci jadwal. Uang jaminannya pasti balik penuh saat kendaraan kembali aman, lalu E-Voucher QR langsung keluar!"),
        ],
    },
    {
        "id": "ch6_pesanan_syarat",
        "dur": 23.0,
        "lines": [
            ("id-ID-GadisNeural", "+12%", "+4Hz", "Sesudah pesan, kamu bisa cek status pesananmu kapan aja di menu Pesanan Saya, termasuk kalau mau balikin kendaraan dan cek uang jaminanmu!"),
            ("id-ID-ArdiNeural", "+12%", "+4Hz", "Di menu Syarat Sewa, aturannya juga adil banget: ada waktu toleransi telat gratis satu jam, dan kalau batal dua hari sebelumnya uang bisa balik penuh!"),
        ],
    },
    {
        "id": "ch7_rute_admin",
        "dur": 35.5,
        "lines": [
            ("id-ID-GadisNeural", "+14%", "+6Hz", "Baru pertama kali ke Danau Toba? Buka aja Panduan Rute! Udah ada tiga jalur wisata seru lengkap sama peta Google Maps yang tinggal klik!"),
            ("id-ID-ArdiNeural", "+12%", "+4Hz", "Ada juga tombol chat WhatsApp Admin dan nomor darurat dua puluh empat jam kalau kamu butuh bantuan di jalan!"),
            ("id-ID-GadisNeural", "+11%", "+4Hz", "Selain untuk wisatawan, website ini juga punya halaman khusus buat staf dan pemilik kendaraan untuk mengecek pesanan, kondisi kendaraan, dan laporan keuangan yang rapi!"),
        ],
    },
    {
        "id": "ch8_outro",
        "dur": 27.0,
        "lines": [
            ("id-ID-ArdiNeural", "+14%", "+5Hz", "Lengkap banget kan? Mulai dari pilih kendaraan, cek jadwal kosong, KTP asli gak ditahan, bayar QRIS, E-Voucher, sampai peta rute wisata!"),
            ("id-ID-GadisNeural", "+15%", "+6Hz", "Yuk cobain sekarang di tao-toba-mobility.vercel.app dan bikin liburanmu di Danau Toba makin seru! Horas, jelajah Toba lebih mudah!"),
        ],
    },
]


def decode_mp3(path: Path) -> np.ndarray:
    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(path), "-f", "s16le", "-ac", "1", "-ar", str(SR), "-"],
    )
    return np.frombuffer(raw, dtype=np.int16).astype(np.float64) / 32768.0


def build_energetic_beat(total_sec: float) -> np.ndarray:
    n = int(round(total_sec * SR))
    beat_sec = 60.0 / 118.0
    mix = np.zeros(n, dtype=np.float64)
    chords = [
        (349.23, 440.00, 523.25, 659.25),
        (392.00, 493.88, 587.33, 659.25),
        (329.63, 392.00, 493.88, 587.33),
        (220.00, 329.63, 392.00, 523.25),
    ]
    bass_roots = [87.31, 98.00, 82.41, 110.00]
    arp_offsets = [0, 1, 2, 3, 2, 1, 3, 2]
    total_beats = int(total_sec / beat_sec) + 2
    rng = np.random.default_rng(42)

    for b in range(total_beats):
        bs = int(b * beat_sec * SR)
        if bs >= n:
            break
        bar = (b // 4) % 4
        beat_in_bar = b % 4

        k_len = min(n - bs, int(0.16 * SR))
        kt = np.arange(k_len) / SR
        kick_freq = 50.0 + 115.0 * np.exp(-kt * 32.0)
        mix[bs : bs + k_len] += 0.24 * np.sin(2 * np.pi * kick_freq * kt) * np.exp(-kt * 16.0)

        if beat_in_bar in (1, 3):
            c_len = min(n - bs, int(0.14 * SR))
            ct = np.arange(c_len) / SR
            noise = rng.normal(0, 1, c_len)
            clap = noise * np.exp(-ct * 26.0) + 0.35 * np.sin(2 * np.pi * 190 * ct) * np.exp(-ct * 22.0)
            mix[bs : bs + c_len] += 0.09 * clap

        hh_s = bs + int(0.5 * beat_sec * SR)
        if hh_s < n:
            h_len = min(n - hh_s, int(0.06 * SR))
            ht = np.arange(h_len) / SR
            mix[hh_s : hh_s + h_len] += 0.045 * rng.normal(0, 1, h_len) * np.exp(-ht * 55.0)

        bf = bass_roots[bar]
        for sub, amp in [(0.0, 0.16), (0.5 * beat_sec, 0.12)]:
            ss = bs + int(sub * SR)
            if ss >= n:
                continue
            blen = min(n - ss, int(0.22 * SR))
            bt = np.arange(blen) / SR
            mix[ss : ss + blen] += amp * (np.sin(2 * np.pi * bf * bt) + 0.4 * np.sin(2 * np.pi * 2 * bf * bt)) * np.exp(-bt * 8.0)

        if beat_in_bar == 0:
            slen = min(n - bs, int(1.6 * beat_sec * SR))
            st = np.arange(slen) / SR
            env = np.minimum(1.0, st / 0.02) * np.exp(-st * 2.2)
            mix[bs : bs + slen] += 0.12 * env * (sum(np.sin(2 * np.pi * f * st) for f in chords[bar]) / 4.0)

        for sub_idx in range(2):
            ps = bs + int(sub_idx * 0.5 * beat_sec * SR)
            if ps >= n:
                continue
            plen = min(n - ps, int(0.24 * SR))
            pt = np.arange(plen) / SR
            pf = chords[bar][arp_offsets[(beat_in_bar * 2 + sub_idx) % len(arp_offsets)]]
            mix[ps : ps + plen] += 0.085 * (np.sin(2 * np.pi * pf * pt) + 0.3 * np.sin(4 * np.pi * pf * pt)) * np.exp(-pt * 14.0)

    return mix


def add_whoosh_pop(buf: np.ndarray, time_sec: float) -> None:
    s = int(round(time_sec * SR))
    dur = int(0.32 * SR)
    e = min(len(buf), s + dur)
    if s < 0 or s >= len(buf):
        return
    lt = np.arange(e - s) / SR
    pop = np.exp(-lt * 14.0) * (0.5 * np.sin(2 * np.pi * (880 + 440 * lt) * lt) + 0.3 * np.sin(2 * np.pi * 1320 * lt))
    buf[s:e] += 0.16 * pop


async def main() -> None:
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    AUDIO_OUT.parent.mkdir(parents=True, exist_ok=True)

    n = int(round(TOTAL_SEC * SR))
    vo_buf = np.zeros(n, dtype=np.float64)
    speech_mask = np.zeros(n, dtype=np.float64)
    vo_events = []
    chapters_out = []

    print("Synthesizing light, excited Indonesian VO AI (zero-overlap)...")
    line_idx = 0
    ch_start = 0.0

    for ch in CHAPTERS:
        ch_id = ch["id"]
        ch_dur = ch["dur"]
        chapters_out.append({
            "id": ch_id,
            "startFrame": int(round(ch_start * FPS)),
            "durationInFrames": int(round(ch_dur * FPS)),
        })

        decoded = []
        for voice, rate, pitch, text in ch["lines"]:
            line_idx += 1
            mp3_path = SCRATCH_DIR / f"line_{line_idx:02d}.mp3"
            if not (mp3_path.exists() and mp3_path.stat().st_size > 1024):
                for attempt in range(4):
                    try:
                        comm = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch)
                        await comm.save(str(mp3_path))
                        break
                    except Exception:
                        if attempt == 3:
                            raise
                        await asyncio.sleep(2.0 * (attempt + 1))
            samples = decode_mp3(mp3_path)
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

    assert abs(ch_start - TOTAL_SEC) < 1e-6

    bgm = build_energetic_beat(TOTAL_SEC)
    for c_item in chapters_out[1:]:
        add_whoosh_pop(bgm, c_item["startFrame"] / FPS)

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
    print(f"Saved audio: {AUDIO_OUT}")


if __name__ == "__main__":
    asyncio.run(main())
