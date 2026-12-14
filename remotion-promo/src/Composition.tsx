import React from "react";
import { Audio } from "@remotion/media";
import { AbsoluteFill, Composition, Sequence, staticFile } from "remotion";
import timelineData from "./timelineData.json";
import { TopHud, SubtitleOverlay } from "./components/MotionWidgets";
import {
  BookingScene,
  CatalogScene,
  IntroScene,
  JadwalScene,
  OutroScene,
  PesananSyaratScene,
  QrisVoucherScene,
  RuteAdminScene,
} from "./scenes/Scenes";

const SCENE_MAP: Record<string, React.FC> = {
  ch1_intro: IntroScene,
  ch2_catalog: CatalogScene,
  ch3_booking: BookingScene,
  ch4_jadwal: JadwalScene,
  ch5_qris_voucher: QrisVoucherScene,
  ch6_pesanan_syarat: PesananSyaratScene,
  ch7_rute_admin: RuteAdminScene,
  ch8_outro: OutroScene,
};

export const TaoTobaPromoVideo: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: "#dcecf8" }}>
      <Audio src={staticFile("audio/soundtrack_4m.wav")} />

      {timelineData.chapters.map((ch) => {
        const SceneComponent = SCENE_MAP[ch.id];
        if (!SceneComponent) return null;
        return (
          <Sequence
            key={ch.id}
            name={ch.id}
            from={ch.startFrame}
            durationInFrames={ch.durationInFrames}
            premountFor={30}
          >
            <SceneComponent />
          </Sequence>
        );
      })}

      <TopHud />
      <SubtitleOverlay />
    </AbsoluteFill>
  );
};

export const MyComposition: React.FC = () => {
  return (
    <Composition
      id="TaoTobaPromo4Min"
      component={TaoTobaPromoVideo}
      durationInFrames={timelineData.durationInFrames}
      fps={timelineData.fps}
      width={1920}
      height={1080}
    />
  );
};
