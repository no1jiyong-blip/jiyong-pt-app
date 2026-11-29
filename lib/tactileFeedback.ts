"use client";

import { useState } from "react";
import type { CSSProperties, PointerEvent } from "react";

/* 3단계 피드백 차등 정책 — 앱 전역 공용
   - chip:     선택 칩 — 스프링 모션만, 소리·진동 없음
   - cta:      단계 이동 — 스프링 + 가벼운 10ms 진동, 소리 없음
   - complete: 최종 저장/완료 — 스프링 + 완료 차임 1회 + 마무리 진동 */
export type FeedbackTier = "chip" | "cta" | "complete";

let sharedAudioCtx: AudioContext | null = null;

function canVibrate(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
}

export function playCompletionChime() {
  if (typeof window === "undefined") return;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume().catch(() => {});
  }

  const now = sharedAudioCtx.currentTime;

  const playTone = (freq: number, startOffset: number, duration: number, peakGain: number) => {
    if (!sharedAudioCtx) return;
    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now + startOffset);

    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.linearRampToValueAtTime(peakGain, now + startOffset + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

    osc.connect(gain);
    gain.connect(sharedAudioCtx.destination);

    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.02);
  };

  // 최종 완료 시에만 울리는 맑은 2음 차임
  playTone(783.99, 0, 0.14, 0.09); // G5
  playTone(1046.5, 0.075, 0.22, 0.11); // C6
}

export function triggerTierFeedback(tier: FeedbackTier) {
  if (tier === "chip") {
    // 칩 선택 시에는 소리·진동 없이 스프링 모션만
    return;
  }

  if (tier === "cta") {
    // 단계 이동 CTA는 가벼운 촉각만 (효과음 없음)
    if (canVibrate()) {
      navigator.vibrate?.(10);
    }
    return;
  }

  // 최종 완료/저장 시에만 차임 사운드 + 마무리 진동 리듬
  playCompletionChime();
  if (canVibrate()) {
    navigator.vibrate?.([12, 40, 18]);
  }
}

/* 토스식 쫀득한 스프링 터치 — tier에 따라 눌림 강도와 피드백을 다르게 준다.
   전체 폭 CTA/완료 버튼은 pressScale 0.975(좌우 출렁임 없이 단단하게), 작은 선택
   칩은 0.955(작은 면적에서도 손맛이 느껴지게)가 기본값이며 호출부에서 덮어쓸 수 있다. */
export function useTactilePress(options?: {
  tier?: FeedbackTier;
  pressScale?: number;
  onPress?: () => void;
  disabled?: boolean;
}) {
  const {
    tier = "chip",
    pressScale = tier === "chip" ? 0.955 : 0.975,
    onPress,
    disabled = false,
  } = options ?? {};

  const [pressed, setPressed] = useState(false);

  const handlers = {
    onPointerDown: (e: PointerEvent) => {
      if (disabled) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      setPressed(true);
    },
    onPointerUp: () => setPressed(false),
    onPointerCancel: () => setPressed(false),
    onPointerLeave: () => setPressed(false),
    onClick: () => {
      if (disabled) return;
      triggerTierFeedback(tier);
      onPress?.();
    },
  };

  const tactileStyle: CSSProperties = {
    transform: pressed ? `scale(${pressScale})` : "scale(1)",
    transition: pressed
      ? "transform 75ms cubic-bezier(0.2, 0, 0, 1)"
      : "transform 340ms cubic-bezier(0.34, 1.48, 0.64, 1)",
    touchAction: "manipulation",
    WebkitTapHighlightColor: "transparent",
    userSelect: "none",
    willChange: "transform",
  };

  return { pressed, handlers, tactileStyle };
}
