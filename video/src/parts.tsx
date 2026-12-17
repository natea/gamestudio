import React from 'react';
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  random,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {colors, fonts} from './theme';

const ease = Easing.inOut(Easing.cubic);

export const fadeInOut = (frame: number, start: number, end: number, len = 12) =>
  interpolate(frame, [start, start + len, end - len, end], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

/** Dark, warm night backdrop with slowly drifting glowing berries. */
export const Backdrop: React.FC<{dots?: number}> = ({dots = 26}) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse at 18% 10%, rgba(244,160,80,0.20), transparent 55%),
          radial-gradient(ellipse at 85% 95%, rgba(90,220,200,0.12), transparent 55%),
          radial-gradient(ellipse at 50% 50%, #1d1522, ${colors.bg} 75%)`,
      }}
    >
      {new Array(dots).fill(0).map((_, i) => {
        const x = random(`x${i}`) * 1920;
        const y0 = random(`y${i}`) * 1080;
        const size = 4 + random(`s${i}`) * 10;
        const speed = 0.15 + random(`v${i}`) * 0.35;
        const y = ((y0 - frame * speed) % 1120 + 1120) % 1120 - 20;
        const twinkle = 0.35 + 0.35 * Math.sin(frame / 20 + i * 1.7);
        const warm = random(`c${i}`) > 0.7;
        const c = warm ? colors.amber : colors.teal;
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: x,
              top: y,
              width: size,
              height: size,
              borderRadius: '50%',
              background: c,
              opacity: twinkle,
              boxShadow: `0 0 ${size * 2.5}px ${size}px ${c}55`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

export type Cam = {s: number; cx: number; cy: number};

/** An image inside a fixed window, panned and zoomed from one camera to another. */
export const PanImage: React.FC<{
  src: string;
  natW: number;
  natH: number;
  w: number;
  h: number;
  from: Cam;
  to: Cam;
  dur: number;
  start?: number;
}> = ({src, natW, natH, w, h, from, to, dur, start = 0}) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame, [start, start + dur], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: ease,
  });
  const s = from.s + (to.s - from.s) * t;
  const cx = from.cx + (to.cx - from.cx) * t;
  const cy = from.cy + (to.cy - from.cy) * t;
  // Cover the window at s = 1.
  const base = Math.max(w / natW, h / natH);
  const imgW = natW * base * s;
  const imgH = natH * base * s;
  const left = Math.min(0, Math.max(w - imgW, w / 2 - cx * imgW));
  const top = Math.min(0, Math.max(h - imgH, h / 2 - cy * imgH));
  return (
    <Img
      src={staticFile(src)}
      style={{position: 'absolute', left, top, width: imgW, height: imgH}}
    />
  );
};

export const Chips: React.FC<{items: string[]; start: number; color?: string}> = ({
  items,
  start,
  color = colors.amber,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return (
    <div style={{display: 'flex', gap: 18, justifyContent: 'center', flexWrap: 'nowrap'}}>
      {items.map((item, i) => {
        const p = spring({frame: frame - start - i * 5, fps, config: {damping: 14}});
        return (
          <div
            key={item}
            style={{
              fontFamily: fonts.body,
              fontWeight: 600,
              fontSize: 34,
              color: colors.ink,
              padding: '10px 26px',
              borderRadius: 999,
              border: `2px solid ${color}`,
              background: 'rgba(30, 20, 30, 0.85)',
              boxShadow: `0 0 22px ${color}44`,
              opacity: p,
              transform: `translateY(${(1 - p) * 24}px)`,
              whiteSpace: 'nowrap',
            }}
          >
            {item}
          </div>
        );
      })}
    </div>
  );
};

export type CaptionSpec = {
  start: number;
  end: number;
  title: string;
  sub?: string;
  chips?: string[];
  chipColor?: string;
};

/** Large caption in the band under the window. */
export const Caption: React.FC<CaptionSpec & {top?: number}> = ({
  start,
  end,
  title,
  sub,
  chips,
  chipColor,
  top = 812,
}) => {
  const frame = useCurrentFrame();
  const o = fadeInOut(frame, start, end);
  const rise = interpolate(frame, [start, start + 14], [18, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
  return (
    <div
      style={{
        position: 'absolute',
        left: 80,
        right: 80,
        top,
        height: 1080 - top - 30,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 18,
        opacity: o,
        transform: `translateY(${rise}px)`,
        textAlign: 'center',
      }}
    >
      <div
        style={{
          fontFamily: fonts.display,
          fontWeight: 600,
          fontSize: 66,
          lineHeight: 1.1,
          color: colors.ink,
          textShadow: '0 4px 24px rgba(0,0,0,0.6)',
        }}
      >
        {title}
      </div>
      {sub ? (
        <div style={{fontFamily: fonts.body, fontSize: 36, color: colors.muted, lineHeight: 1.3}}>
          {sub}
        </div>
      ) : null}
      {chips ? <Chips items={chips} start={start + 8} color={chipColor} /> : null}
    </div>
  );
};

export type Shot = {
  src: string;
  natW: number;
  natH: number;
  start: number;
  end: number;
  from: Cam;
  to: Cam;
};

export const WIN = {x: 200, y: 56, w: 1520, h: 730};

/** A studio screenshot in a framed window, with captions underneath. */
export const ScreenScene: React.FC<{shots: Shot[]; captions: CaptionSpec[]}> = ({
  shots,
  captions,
}) => {
  const frame = useCurrentFrame();
  const enter = interpolate(frame, [0, 20], [0.96, 1], {
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
  return (
    <AbsoluteFill>
      <Backdrop />
      <div
        style={{
          position: 'absolute',
          left: WIN.x,
          top: WIN.y,
          width: WIN.w,
          height: WIN.h,
          borderRadius: 24,
          overflow: 'hidden',
          border: `2px solid ${colors.line}`,
          boxShadow: '0 30px 80px rgba(0,0,0,0.65), 0 0 60px rgba(244,184,96,0.12)',
          transform: `scale(${enter})`,
          background: '#0b090d',
        }}
      >
        {shots.map((shot, i) => {
          const fadeIn = i === 0 ? 1 : interpolate(frame, [shot.start, shot.start + 15], [0, 1], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });
          const visible = frame >= shot.start - 1 && frame <= shot.end + 16;
          if (!visible) return null;
          return (
            <AbsoluteFill key={shot.src + i} style={{opacity: fadeIn}}>
              <PanImage
                src={shot.src}
                natW={shot.natW}
                natH={shot.natH}
                w={WIN.w}
                h={WIN.h}
                from={shot.from}
                to={shot.to}
                start={shot.start}
                dur={shot.end - shot.start}
              />
            </AbsoluteFill>
          );
        })}
      </div>
      {captions.map((c, i) => (
        <Caption key={i} {...c} />
      ))}
    </AbsoluteFill>
  );
};
