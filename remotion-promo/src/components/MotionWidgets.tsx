import React from "react";
import { Video } from "@remotion/media";
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import timelineData from "../timelineData.json";

export interface ZoomKeyframe {
  sec: number;
  scale: number;
  originX: number; // percentage 0..100
  originY: number; // percentage 0..100
}

export const TobaBackdrop: React.FC<{ variant?: "bright" | "vivid" }> = ({
  variant = "bright",
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const kenBurns = interpolate(frame, [0, durationInFrames], [1.02, 1.1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const orbShift = Math.sin(frame * 0.025) * 28;

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#dcecf8" }}>
      <Img
        src={staticFile("images/hero-toba.jpg")}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          scale: String(kenBurns),
          filter: variant === "bright" ? "blur(5px) saturate(1.15)" : "blur(1px) saturate(1.2)",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            variant === "bright"
              ? "linear-gradient(145deg, rgba(235,245,255,0.72) 0%, rgba(214,235,252,0.58) 55%, rgba(232,244,255,0.76) 100%)"
              : "linear-gradient(160deg, rgba(235,245,255,0.38) 0%, rgba(15,23,42,0.18) 100%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 140 + orbShift,
          top: 90 - orbShift * 0.5,
          width: 420,
          height: 420,
          borderRadius: 999,
          background: "radial-gradient(circle, rgba(0,122,255,0.18) 0%, rgba(0,122,255,0) 70%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          right: 120 - orbShift,
          bottom: 80 + orbShift * 0.4,
          width: 480,
          height: 480,
          borderRadius: 999,
          background: "radial-gradient(circle, rgba(14,143,166,0.18) 0%, rgba(14,143,166,0) 70%)",
        }}
      />
    </AbsoluteFill>
  );
};

export const BrowserZoomStage: React.FC<{
  videoSrc: string;
  urlLabel?: string;
  playbackRate?: number;
  trimBeforeSec?: number;
  zoomKeyframes: ZoomKeyframe[];
}> = ({ videoSrc, playbackRate = 1, trimBeforeSec = 0, zoomKeyframes }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const enter = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 120, mass: 0.9 },
  });
  const exit = interpolate(
    frame,
    [Math.max(0, durationInFrames - 10), durationInFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  const secs = frame / fps;
  const inputRange = zoomKeyframes.map((k) => k.sec);
  const scale =
    zoomKeyframes.length > 1
      ? interpolate(
          secs,
          inputRange,
          zoomKeyframes.map((k) => k.scale),
          {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: Easing.inOut(Easing.cubic),
          }
        )
      : zoomKeyframes[0]?.scale ?? 1;

  const ox =
    zoomKeyframes.length > 1
      ? interpolate(
          secs,
          inputRange,
          zoomKeyframes.map((k) => k.originX),
          { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) }
        )
      : zoomKeyframes[0]?.originX ?? 50;

  const oy =
    zoomKeyframes.length > 1
      ? interpolate(
          secs,
          inputRange,
          zoomKeyframes.map((k) => k.originY),
          { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) }
        )
      : zoomKeyframes[0]?.originY ?? 50;

  return (
    <AbsoluteFill
      style={{
        overflow: "hidden",
        background: "#e9f2fa",
        opacity: enter * exit,
      }}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          transformOrigin: `${ox}% ${oy}%`,
          transform: `scale(${scale})`,
        }}
      >
        <Video
          src={staticFile(videoSrc)}
          playbackRate={playbackRate}
          trimBefore={Math.round(trimBeforeSec * fps)}
          muted
          objectFit="cover"
          style={{
            width: "100%",
            height: "100%",
          }}
        />
      </div>
    </AbsoluteFill>
  );
};

export const MotionCallout: React.FC<{
  badge: string;
  title: string;
  desc: string;
  x: number;
  y: number;
  width?: number;
  accent?: string;
  startSec: number;
  endSec: number;
}> = ({
  badge,
  title,
  desc,
  x,
  y,
  width = 410,
  accent = "#007aff",
  startSec,
  endSec,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const startF = Math.round(startSec * fps);
  const endF = Math.round(endSec * fps);
  if (frame < startF || frame > endF) return null;

  const pop = spring({
    frame: frame - startF,
    fps,
    config: { damping: 14, stiffness: 150 },
  });
  const fadeOut = interpolate(frame, [endF - 10, endF], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const dy = interpolate(pop, [0, 1], [24, 0]);

  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width,
        padding: "14px 18px",
        borderRadius: 18,
        background: "rgba(15, 23, 42, 0.86)",
        border: `2px solid ${accent}`,
        boxShadow: "0 18px 40px rgba(15, 23, 42, 0.32)",
        color: "#ffffff",
        fontFamily: "Segoe UI, sans-serif",
        opacity: pop * fadeOut,
        scale: String(interpolate(pop, [0, 1], [0.9, 1])),
        translate: `0px ${dy}px`,
        zIndex: 40,
      }}
    >
      <div
        style={{
          display: "inline-block",
          padding: "3px 10px",
          borderRadius: 999,
          background: accent,
          color: "#ffffff",
          fontSize: 12,
          fontWeight: 800,
          marginBottom: 6,
        }}
      >
        {badge}
      </div>
      <div style={{ fontSize: 20, fontWeight: 800, lineHeight: 1.25 }}>{title}</div>
      <div style={{ fontSize: 15, color: "#cbd5e1", marginTop: 4, lineHeight: 1.38 }}>{desc}</div>
    </div>
  );
};

export const TopHud: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const steps = [
    { id: "ch1_intro", label: "Intro" },
    { id: "ch2_catalog", label: "Pilih Unit" },
    { id: "ch3_booking", label: "Cara Pesan" },
    { id: "ch4_jadwal", label: "Jadwal" },
    { id: "ch5_qris_voucher", label: "Bayar & Tiket" },
    { id: "ch6_pesanan_syarat", label: "Pesanan" },
    { id: "ch7_rute_admin", label: "Peta Rute" },
    { id: "ch8_outro", label: "Selesai" },
  ];

  const activeChapter =
    timelineData.chapters.find(
      (c) => frame >= c.startFrame && frame < c.startFrame + c.durationInFrames
    )?.id ?? "ch1_intro";

  const pulse = 0.6 + 0.4 * Math.sin(frame * 0.16);

  return (
    <div
      style={{
        position: "absolute",
        left: 24,
        right: 24,
        top: 14,
        height: 52,
        borderRadius: 999,
        background: "rgba(255, 255, 255, 0.84)",
        border: "1.5px solid rgba(255, 255, 255, 0.96)",
        boxShadow: "0 10px 26px rgba(15, 39, 68, 0.14)",
        display: "flex",
        alignItems: "center",
        padding: "0 16px",
        gap: 12,
        fontFamily: "Segoe UI, sans-serif",
        zIndex: 60,
      }}
    >
      <Img
        src={staticFile("images/logo.jpeg")}
        style={{ width: 34, height: 34, borderRadius: 999, objectFit: "cover" }}
      />
      <div style={{ fontWeight: 800, fontSize: 17, color: "#0f172a" }}>Tao Toba Mobility</div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "4px 10px",
          borderRadius: 999,
          background: "rgba(220, 38, 38, 0.12)",
          color: "#b91c1c",
          fontSize: 12,
          fontWeight: 800,
        }}
      >
        <span
          style={{
            width: 7,
            height: 7,
            borderRadius: 99,
            background: "#dc2626",
            opacity: pulse,
          }}
        />
        WEBSITE LIVE
      </div>

      <div style={{ marginLeft: "auto", display: "flex", gap: 6, alignItems: "center" }}>
        {steps.map((s) => {
          const active = s.id === activeChapter;
          return (
            <div
              key={s.id}
              style={{
                padding: "5px 12px",
                borderRadius: 999,
                background: active ? "#007aff" : "rgba(15, 23, 42, 0.06)",
                color: active ? "#ffffff" : "#475569",
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              {s.label}
            </div>
          );
        })}
        <div
          style={{
            marginLeft: 6,
            fontSize: 13,
            fontWeight: 700,
            color: "#0f172a",
            minWidth: 48,
            textAlign: "right",
          }}
        >
          {Math.floor(frame / fps / 60)}:{String(Math.floor(frame / fps) % 60).padStart(2, "0")}
        </div>
      </div>
    </div>
  );
};

export const SubtitleOverlay: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const sec = frame / fps;

  const active = timelineData.captions.find((c) => sec >= c.startSec && sec <= c.endSec);

  return (
    <>
      {active && (
        <div
          style={{
            position: "absolute",
            left: 140,
            right: 140,
            bottom: 18,
            padding: "12px 24px",
            borderRadius: 18,
            background: "rgba(15, 23, 42, 0.86)",
            border: "1.5px solid rgba(255, 255, 255, 0.22)",
            boxShadow: "0 14px 36px rgba(0, 0, 0, 0.28)",
            display: "flex",
            alignItems: "center",
            gap: 16,
            fontFamily: "Segoe UI, sans-serif",
            zIndex: 70,
          }}
        >
          <span
            style={{
              padding: "5px 13px",
              borderRadius: 999,
              background: active.speaker === "Gadis" ? "#007aff" : "#0e8fa6",
              color: "#ffffff",
              fontSize: 14,
              fontWeight: 800,
              flexShrink: 0,
            }}
          >
            {active.speaker.toUpperCase()}
          </span>
          <div style={{ color: "#f8fafc", fontSize: 21, fontWeight: 600, lineHeight: 1.35 }}>
            {active.text}
          </div>
        </div>
      )}

      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 5,
          background: "rgba(255, 255, 255, 0.3)",
          zIndex: 80,
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${(frame / Math.max(1, durationInFrames)) * 100}%`,
            background: "linear-gradient(90deg, #007aff 0%, #0ea5e9 50%, #16a34a 100%)",
          }}
        />
      </div>
    </>
  );
};
