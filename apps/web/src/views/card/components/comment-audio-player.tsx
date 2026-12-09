import { t } from "@lingui/core/macro";
import { useEffect, useRef, useState } from "react";
import { HiPause, HiPlay } from "react-icons/hi2";

function formatTime(seconds: number) {
  const wholeSeconds = Math.floor(seconds);
  return `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(2, "0")}`;
}

export function CommentAudioPlayer({
  src,
  filename,
}: {
  src: string;
  filename: string;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const audio = audioRef.current;
    return () => audio?.pause();
  }, []);

  const togglePlayback = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    setHasError(false);
    if (audio.error) audio.load();
    void audio.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setHasError(true);
    });
  };

  const seek = (time: number) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    audio.currentTime = time;
    setCurrentTime(time);
  };

  const elapsed = duration ? Math.min(currentTime, duration) : currentTime;
  const timeLabel = `${formatTime(elapsed)} / ${duration ? formatTime(duration) : "–:––"}`;
  const action = playing ? t`Pause ${filename}` : t`Play ${filename}`;

  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        hidden
        onDurationChange={({ currentTarget }) =>
          setDuration(
            Number.isFinite(currentTarget.duration)
              ? currentTarget.duration
              : 0,
          )
        }
        onTimeUpdate={({ currentTarget }) =>
          setCurrentTime(currentTarget.currentTime)
        }
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onEmptied={() => {
          setDuration(0);
          setCurrentTime(0);
        }}
        onError={() => {
          setPlaying(false);
          setHasError(true);
        }}
      />
      <button
        type="button"
        aria-label={action}
        title={action}
        onClick={togglePlayback}
        className="flex size-8 shrink-0 items-center justify-center rounded-md bg-light-300 text-light-1000 hover:bg-light-400 focus-visible:outline-2 focus-visible:outline-offset-2 dark:bg-dark-300 dark:text-dark-1000 dark:hover:bg-dark-400"
      >
        {playing ? (
          <HiPause aria-hidden className="size-4" />
        ) : (
          <HiPlay aria-hidden className="size-4" />
        )}
      </button>
      <div className="min-w-0 flex-1">
        <p title={filename} className="truncate text-xs leading-4 font-medium">
          {filename}
        </p>
        {hasError ? (
          <p
            role="status"
            className="text-xs text-light-900 dark:text-dark-800"
          >{t`Audio could not be played.`}</p>
        ) : (
          <div className="flex max-w-xs items-center gap-2">
            <div className="relative flex h-4 min-w-0 flex-1 items-center">
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 h-1 overflow-hidden rounded-full bg-light-500 dark:bg-dark-400"
              >
                <div
                  className="h-full rounded-full bg-light-900 dark:bg-dark-950"
                  style={{
                    width: duration ? `${(elapsed / duration) * 100}%` : 0,
                  }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={duration || 1}
                step="any"
                value={duration ? elapsed : 0}
                disabled={!duration}
                aria-label={t`Seek in ${filename}`}
                aria-valuetext={timeLabel}
                onChange={(event) => seek(event.currentTarget.valueAsNumber)}
                className="relative h-full w-full min-w-0 cursor-pointer appearance-none rounded-sm bg-transparent text-light-1000 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-default disabled:opacity-40 dark:text-dark-1000 [&::-moz-range-progress]:bg-transparent [&::-moz-range-thumb]:size-2 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-current [&::-moz-range-track]:bg-transparent [&::-webkit-slider-thumb]:size-2 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-current"
              />
            </div>
            <span className="shrink-0 text-[11px] leading-4 whitespace-nowrap text-light-900 tabular-nums dark:text-dark-800">
              {timeLabel}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
