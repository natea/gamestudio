import React from 'react';
import {AbsoluteFill, Easing, interpolate, staticFile, useCurrentFrame} from 'remotion';
import {Audio} from '@remotion/media';
import {linearTiming, TransitionSeries} from '@remotion/transitions';
import {fade} from '@remotion/transitions/fade';
import {Backdrop, ScreenScene, PanImage, Cam, fadeInOut} from './parts';
import {colors, fonts} from './theme';

const UI = {natW: 1280, natH: 860};
const T = 15; // crossfade length in frames

const SCENES = {
  title: 135,
  describe: 180,
  agent: 270,
  playtest: 270,
  assets: 300,
  release: 210,
  glowberry: 270,
  spellchess: 270,
  credits: 285,
};

export const TOTAL_FRAMES =
  Object.values(SCENES).reduce((a, b) => a + b, 0) - T * (Object.keys(SCENES).length - 1);

// ---------- Title ----------
const Title: React.FC = () => {
  const frame = useCurrentFrame();
  const t1 = fadeInOut(frame, 8, SCENES.title + 30, 20);
  const t2 = fadeInOut(frame, 30, SCENES.title + 30, 20);
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{filter: 'blur(3px) brightness(0.5) saturate(1.1)'}}>
        <PanImage
          src="glowberry/1-searchlight.jpg"
          natW={1280}
          natH={720}
          w={1920}
          h={1080}
          from={{s: 1.08, cx: 0.5, cy: 0.5}}
          to={{s: 1.2, cx: 0.55, cy: 0.5}}
          dur={SCENES.title}
        />
      </AbsoluteFill>
      <AbsoluteFill
        style={{background: 'radial-gradient(ellipse at center, rgba(18,14,22,0.35), rgba(18,14,22,0.9) 80%)'}}
      />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', textAlign: 'center'}}>
        <div
          style={{
            fontFamily: fonts.display,
            fontWeight: 700,
            fontSize: 168,
            color: colors.ink,
            opacity: t1,
            transform: `translateY(${(1 - t1) * 20}px)`,
            textShadow: `0 0 60px ${colors.amber}55`,
          }}
        >
          Game Studio
        </div>
        <div
          style={{
            fontFamily: fonts.body,
            fontSize: 50,
            color: colors.amber,
            marginTop: 20,
            opacity: t2,
          }}
        >
          Describe a game. Play it a few minutes later.
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------- Game showcase ----------
type Still = {src: string; natW: number; natH: number; from: Cam; to: Cam};

const Showcase: React.FC<{
  stills: Still[];
  dur: number;
  name: string;
  tagline: string;
  url: string;
}> = ({stills, dur, name, tagline, url}) => {
  const frame = useCurrentFrame();
  const each = Math.ceil(dur / stills.length);
  const o = fadeInOut(frame, 12, dur + 40, 16);
  return (
    <AbsoluteFill style={{background: colors.bg}}>
      {stills.map((s, i) => {
        const start = i * each;
        if (frame < start - 1 || frame > start + each + 20) return null;
        const op = i === 0 ? 1 : interpolate(frame, [start, start + 14], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        return (
          <AbsoluteFill key={s.src} style={{opacity: op}}>
            <PanImage {...s} w={1920} h={1080} start={start} dur={each + 15} />
          </AbsoluteFill>
        );
      })}
      <AbsoluteFill
        style={{
          background:
            'linear-gradient(to top, rgba(14,10,18,0.95) 0%, rgba(14,10,18,0.75) 24%, rgba(14,10,18,0) 48%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 110,
          bottom: 84,
          opacity: o,
          transform: `translateY(${(1 - o) * 16}px)`,
        }}
      >
        <div
          style={{
            fontFamily: fonts.body,
            fontWeight: 600,
            fontSize: 30,
            letterSpacing: 4,
            textTransform: 'uppercase',
            color: colors.teal,
          }}
        >
          Made with Game Studio
        </div>
        <div
          style={{
            fontFamily: fonts.display,
            fontWeight: 700,
            fontSize: 120,
            lineHeight: 1.05,
            color: colors.ink,
            textShadow: '0 6px 30px rgba(0,0,0,0.7)',
          }}
        >
          {name}
        </div>
        <div style={{fontFamily: fonts.body, fontSize: 46, color: colors.ink, marginTop: 6}}>
          {tagline}
        </div>
        <div style={{fontFamily: fonts.body, fontWeight: 600, fontSize: 38, color: colors.amber, marginTop: 14}}>
          {url}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------- Credits ----------
const Credit: React.FC<{label: string; by: string; url: string; delay: number}> = ({
  label,
  by,
  url,
  delay,
}) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [delay, delay + 15], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
  return (
    <div style={{opacity: o, transform: `translateY(${(1 - o) * 14}px)`, textAlign: 'center'}}>
      <div style={{fontFamily: fonts.display, fontWeight: 600, fontSize: 54, color: colors.ink}}>{label}</div>
      <div style={{fontFamily: fonts.body, fontSize: 32, color: colors.muted, marginTop: 4}}>{by}</div>
      <div style={{fontFamily: fonts.body, fontWeight: 500, fontSize: 32, color: colors.amber, marginTop: 4}}>
        {url}
      </div>
    </div>
  );
};

const Credits: React.FC = () => {
  const frame = useCurrentFrame();
  const head = interpolate(frame, [5, 20], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const repo = interpolate(frame, [80, 98], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill>
      <Backdrop dots={34} />
      <AbsoluteFill
        style={{alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 46}}
      >
        <div
          style={{
            fontFamily: fonts.body,
            fontWeight: 600,
            fontSize: 32,
            letterSpacing: 5,
            textTransform: 'uppercase',
            color: colors.teal,
            opacity: head,
          }}
        >
          Built on
        </div>
        <Credit
          label="awesome-gamedev-agent-skills"
          by="by gamedev-skills"
          url="gamedev-skills.github.io/awesome-gamedev-agent-skills"
          delay={14}
        />
        <Credit label="WanGP and Deepy Prime" by="by deepbeepmeep" url="wangp.ai" delay={38} />
        <div
          style={{
            marginTop: 30,
            opacity: repo,
            padding: '26px 56px',
            borderRadius: 24,
            border: `2px solid ${colors.amber}`,
            background: 'rgba(30, 20, 30, 0.8)',
            boxShadow: `0 0 50px ${colors.amber}33`,
            textAlign: 'center',
          }}
        >
          <div style={{fontFamily: fonts.body, fontSize: 32, color: colors.muted}}>Get Game Studio</div>
          <div style={{fontFamily: fonts.display, fontWeight: 600, fontSize: 64, color: colors.ink}}>
            github.com/natea/gamestudio
          </div>
        </div>
        <div style={{fontFamily: fonts.body, fontSize: 26, color: colors.muted, opacity: repo * 0.8}}>
          Music: the night theme from Glowberry, made with ACE-Step 1.5
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------- Music ----------
const Music: React.FC = () => {
  const frame = useCurrentFrame();
  const volume = interpolate(
    frame,
    [0, 30, TOTAL_FRAMES - 90, TOTAL_FRAMES - 5],
    [0, 0.16, 0.16, 0],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );
  return <Audio src={staticFile('night-music.ogg')} loop volume={volume} />;
};

// ---------- Composition ----------
export const Explainer: React.FC = () => {
  const scenes: [number, React.ReactNode][] = [
    [SCENES.title, <Title />],
    [
      SCENES.describe,
      <ScreenScene
        shots={[
          {src: 'process/home.png', ...UI, start: 0, end: SCENES.describe, from: {s: 1, cx: 0.4, cy: 0.3}, to: {s: 1.75, cx: 0.5, cy: 0.2}},
        ]}
        captions={[
          {
            start: 10,
            end: SCENES.describe + 20,
            title: 'Describe your game in a chat',
            sub: 'A fox collects glowing berries, and has to stay out of the owl\'s sight.',
          },
        ]}
      />,
    ],
    [
      SCENES.agent,
      <ScreenScene
        shots={[
          {src: 'process/play.png', ...UI, start: 0, end: SCENES.agent, from: {s: 1.9, cx: 0.17, cy: 0.35}, to: {s: 1.5, cx: 0.3, cy: 0.45}},
        ]}
        captions={[
          {
            start: 8,
            end: 140,
            title: 'A coding agent on your computer writes it',
            chips: ['Claude Code', 'Codex', 'OpenCode', 'Gemini CLI', 'Grok Build'],
          },
          {
            start: 140,
            end: SCENES.agent + 20,
            title: 'In Phaser for 2D or three.js for 3D',
            sub: 'Guided by the awesome-gamedev-agent-skills pack',
          },
        ]}
      />,
    ],
    [
      SCENES.playtest,
      <ScreenScene
        shots={[
          {src: 'process/play.png', ...UI, start: 0, end: 135, from: {s: 1.2, cx: 0.65, cy: 0.45}, to: {s: 1.45, cx: 0.66, cy: 0.45}},
          {src: 'process/history.png', ...UI, start: 135, end: SCENES.playtest, from: {s: 1.5, cx: 0.4, cy: 0.35}, to: {s: 1.5, cx: 0.4, cy: 0.6}},
        ]}
        captions={[
          {
            start: 8,
            end: 140,
            title: 'The studio playtests every version in Chrome',
            sub: 'It checks that the game starts and answers the keys, and fixes it if not',
          },
          {
            start: 140,
            end: SCENES.playtest + 20,
            title: 'And keeps each one',
            sub: 'Go back to any earlier version. Nothing is ever lost.',
          },
        ]}
      />,
    ],
    [
      SCENES.assets,
      <ScreenScene
        shots={[
          {src: 'process/assets.png', ...UI, start: 0, end: 150, from: {s: 1.85, cx: 0.36, cy: 0.28}, to: {s: 1.85, cx: 0.36, cy: 0.62}},
          {src: 'glowberry/1-searchlight.jpg', natW: 1280, natH: 720, start: 150, end: SCENES.assets, from: {s: 1.0, cx: 0.5, cy: 0.5}, to: {s: 1.15, cx: 0.55, cy: 0.5}},
        ]}
        captions={[
          {
            start: 8,
            end: 155,
            title: 'WanGP and Deepy Prime make the art and sound',
            sub: 'Pictures, 3D models, music and voices, on an NVIDIA DGX Spark on your network',
          },
          {
            start: 155,
            end: SCENES.assets + 20,
            title: 'All with open models',
            chips: ['Z-Image Turbo', 'Qwen Image Edit', 'TRELLIS.2', 'ACE-Step 1.5', 'Qwen3-TTS'],
            chipColor: colors.teal,
          },
        ]}
      />,
    ],
    [
      SCENES.release,
      <ScreenScene
        shots={[
          {src: 'process/release.png', ...UI, start: 0, end: SCENES.release, from: {s: 1.4, cx: 0.64, cy: 0.35}, to: {s: 1.6, cx: 0.64, cy: 0.62}},
        ]}
        captions={[
          {
            start: 8,
            end: SCENES.release + 20,
            title: 'It checks every license, then releases to itch.io',
            sub: 'A file you may not sell never ships',
          },
        ]}
      />,
    ],
    [
      SCENES.glowberry,
      <Showcase
        dur={SCENES.glowberry}
        name="Glowberry"
        tagline="A stealth fox game. Greed makes you glow."
        url="nateaune.itch.io/glowberry"
        stills={[
          {src: 'glowberry/3-title.jpg', natW: 1280, natH: 720, from: {s: 1.4, cx: 0.5, cy: 0.61}, to: {s: 1.46, cx: 0.5, cy: 0.626}},
          {src: 'glowberry/2-spotted.jpg', natW: 1280, natH: 720, from: {s: 1.2, cx: 0.4, cy: 0.56}, to: {s: 1.38, cx: 0.3, cy: 0.56}},
          {src: 'glowberry/4-caught.jpg', natW: 1280, natH: 720, from: {s: 1.4, cx: 0.55, cy: 0.61}, to: {s: 1.46, cx: 0.5, cy: 0.626}},
        ]}
      />,
    ],
    [
      SCENES.spellchess,
      <Showcase
        dur={SCENES.spellchess}
        name="Spellchess"
        tagline="3D chess where every capture is a spell"
        url="nateaune.itch.io/spellchess"
        stills={[
          {src: 'spellchess/4-opening.jpg', natW: 1280, natH: 633, from: {s: 1.15, cx: 0.5, cy: 0.5}, to: {s: 1.3, cx: 0.5, cy: 0.5}},
          {src: 'spellchess/1-astral-storm.jpg', natW: 1280, natH: 633, from: {s: 1.55, cx: 0.55, cy: 0.5}, to: {s: 1.8, cx: 0.58, cy: 0.5}},
          {src: 'spellchess/3-royal-sunburst.jpg', natW: 1280, natH: 633, from: {s: 1.5, cx: 0.5, cy: 0.52}, to: {s: 1.7, cx: 0.5, cy: 0.52}},
        ]}
      />,
    ],
    [SCENES.credits, <Credits />],
  ];

  return (
    <AbsoluteFill style={{background: colors.bg}}>
      <TransitionSeries>
        {scenes.flatMap(([d, node], i) => {
          const items = [
            <TransitionSeries.Sequence key={`s${i}`} durationInFrames={d}>
              {node}
            </TransitionSeries.Sequence>,
          ];
          if (i < scenes.length - 1) {
            items.push(
              <TransitionSeries.Transition
                key={`t${i}`}
                presentation={fade()}
                timing={linearTiming({durationInFrames: T})}
              />,
            );
          }
          return items;
        })}
      </TransitionSeries>
      <Music />
    </AbsoluteFill>
  );
};

