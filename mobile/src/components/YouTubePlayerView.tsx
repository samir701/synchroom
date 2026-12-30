import { forwardRef, useCallback, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { colors } from '../theme';

type WebViewInstance = WebView<object>;
const SafeWebView = WebView<object>;

export type YTLocalState =
  | 'UNSTARTED'
  | 'ENDED'
  | 'PLAYING'
  | 'PAUSED'
  | 'BUFFERING'
  | 'CUED';

export interface YouTubePlayerHandle {
  loadVideo: (videoId: string, options?: { autoplay?: boolean; startSeconds?: number }) => void;
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
}

interface YouTubePlayerViewProps {
  fullscreen?: boolean;
  onReady: () => void;
  onReset?: () => void;
  onNeedsReload?: () => void;
  onStateChange: (state: YTLocalState, currentTime: number, duration: number) => void;
  onProgress: (currentTime: number, duration: number) => void;
  onError: (code: number) => void;
}

const ORIGIN = 'https://syncroom-frontend-sigma.vercel.app';

const PLAYER_HTML = `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<style>
  html, body { margin: 0; padding: 0; background: #04060B; width: 100%; height: 100%; overflow: hidden; }
  #player, iframe { width: 100%; height: 100%; border: 0; }
</style>
</head>
<body>
<div id="player"></div>
<script>
  var player = null;
  var progressTimer = null;
  var ready = false;
  var pendingLoad = null;
  var pendingSeek = null;
  var desiredState = null; // 'PLAYING' | 'PAUSED' | null
  var enforceUntil = 0;
  var autoplayRetries = 0;
  var lastAutoplayRetryAt = 0;
  var apiScriptLoaded = false;

  function post(payload) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify(payload));
    }
  }

  function mapState(code) {
    switch (code) {
      case 0: return 'ENDED';
      case 1: return 'PLAYING';
      case 2: return 'PAUSED';
      case 3: return 'BUFFERING';
      case 5: return 'CUED';
      default: return 'UNSTARTED';
    }
  }

  function stopTimer() {
    if (progressTimer) { clearInterval(progressTimer); progressTimer = null; }
  }

  function startTimer() {
    stopTimer();
    progressTimer = setInterval(function() {
      if (!player || !ready) return;
      try {
        var t = player.getCurrentTime ? player.getCurrentTime() : 0;
        var d = player.getDuration ? player.getDuration() : 0;
        post({ type: 'progress', currentTime: t || 0, duration: d || 0 });
      } catch (err) {}
    }, 250);
  }

  function execLoad(cmd) {
    var start = Math.max(0, Math.round((Number(cmd.startSeconds) || 0) * 10) / 10);
    var arg = start > 0
      ? { videoId: cmd.videoId, startSeconds: start }
      : { videoId: cmd.videoId };
    desiredState = cmd.autoplay ? 'PLAYING' : 'PAUSED';
    enforceUntil = Date.now() + 2500;
    autoplayRetries = 0;
    lastAutoplayRetryAt = Date.now();
    try {
      if (cmd.autoplay) player.loadVideoById(arg);
      else player.cueVideoById(arg);
    } catch (err) {
      post({ type: 'error', code: -1 });
    }
  }

  window.__syncroomCommand = function(cmd) {
    if (!cmd || !cmd.type) return;
    if (cmd.type === 'load') {
      if (!player || !ready) {
        pendingLoad = cmd;
        desiredState = cmd.autoplay ? 'PLAYING' : 'PAUSED';
        return;
      }
      stopTimer();
      execLoad(cmd);
      return;
    }

    if (cmd.type === 'play') {
      desiredState = 'PLAYING';
      enforceUntil = Date.now() + 1800;
      autoplayRetries = 0;
      lastAutoplayRetryAt = Date.now();
      if (!player || !ready) {
        if (pendingLoad) pendingLoad.autoplay = true;
        return;
      }
      try {
        var vdata = player.getVideoData ? player.getVideoData() : null;
        if (!vdata || !vdata.video_id) {
          post({ type: 'needsReload' });
          return;
        }
        player.playVideo();
      } catch (err) {
        post({ type: 'needsReload' });
      }
      return;
    }

    if (cmd.type === 'pause') {
      desiredState = 'PAUSED';
      enforceUntil = Date.now() + 1800;
      stopTimer();
      if (!player || !ready) {
        if (pendingLoad) pendingLoad.autoplay = false;
        return;
      }
      try {
        player.pauseVideo();
      } catch (err) {}
      return;
    }

    if (cmd.type === 'seek') {
      var target = Math.max(0, Number(cmd.seconds) || 0);
      if (!player || !ready) {
        pendingSeek = target;
        return;
      }
      try {
        player.seekTo(target, true);
        post({
          type: 'progress',
          currentTime: target,
          duration: player.getDuration ? (player.getDuration() || 0) : 0
        });
      } catch (err) {}
    }
  };

  function createPlayer() {
    if (player || !window.YT || !window.YT.Player) return;
    player = new YT.Player('player', {
      width: '100%',
      height: '100%',
      host: 'https://www.youtube.com',
      playerVars: {
        enablejsapi: 1,
        autoplay: 0,
        controls: 1,
        modestbranding: 1,
        rel: 0,
        playsinline: 1,
        origin: '${ORIGIN}'
      },
      events: {
        onReady: function() {
          ready = true;
          post({ type: 'ready' });
          if (pendingLoad) {
            var next = pendingLoad;
            pendingLoad = null;
            execLoad(next);
          }
          if (pendingSeek !== null) {
            var s = pendingSeek;
            pendingSeek = null;
            player.seekTo(s, true);
          }
        },
        onStateChange: function(e) {
          var st = mapState(e.data);
          if (st === 'PLAYING') {
            if (Date.now() < enforceUntil && desiredState === 'PAUSED') {
              try { player.pauseVideo(); } catch (err) {}
              return;
            }
            autoplayRetries = 0;
          } else if (st === 'CUED' && desiredState === 'PLAYING' && autoplayRetries < 2) {
            var now = Date.now();
            if (now - lastAutoplayRetryAt >= 350) {
              autoplayRetries += 1;
              lastAutoplayRetryAt = now;
              try { player.playVideo(); } catch (err) {}
            }
          } else if (Date.now() >= enforceUntil) {
            desiredState = null;
          }

          var t = 0;
          var d = 0;
          try {
            t = player.getCurrentTime ? player.getCurrentTime() : 0;
            d = player.getDuration ? player.getDuration() : 0;
          } catch (err) {}
          post({ type: 'state', state: st, currentTime: t || 0, duration: d || 0 });
          if (st === 'PLAYING') startTimer();
          else stopTimer();
        },
        onError: function(e) {
          stopTimer();
          post({ type: 'error', code: e.data });
        }
      }
    });
  }

  window.onYouTubeIframeAPIReady = function() {
    apiScriptLoaded = true;
    createPlayer();
  };

  function injectYouTubeScript() {
    if (window.YT && window.YT.Player) {
      createPlayer();
      return;
    }
    var tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    tag.onload = function() { apiScriptLoaded = true; };
    document.head.appendChild(tag);
  }

  injectYouTubeScript();
  // Retry loading the IFrame API once on slow/flaky mobile networks
  setTimeout(function() {
    if (!apiScriptLoaded && !ready) {
      injectYouTubeScript();
    }
  }, 5000);
</script>
</body>
</html>`;

interface PendingCommand {
  type: 'load' | 'play' | 'pause' | 'seek';
  videoId?: string;
  autoplay?: boolean;
  startSeconds?: number;
  seconds?: number;
}

export const YouTubePlayerView = forwardRef<YouTubePlayerHandle, YouTubePlayerViewProps>(
  function YouTubePlayerView(
    { fullscreen = false, onReady, onReset, onNeedsReload, onStateChange, onProgress, onError },
    ref,
  ) {
    const webViewRef = useRef<WebViewInstance | null>(null);
    const isReadyRef = useRef(false);
    const pendingLoadRef = useRef<PendingCommand | null>(null);
    const pendingActionRef = useRef<'play' | 'pause' | null>(null);
    const pendingSeekRef = useRef<number | null>(null);
    const lastInjectedLoadRef = useRef<{ videoId: string; at: number } | null>(null);
    const [reloadKey, setReloadKey] = useState(0);

    const inject = useCallback((cmd: PendingCommand) => {
      if (cmd.type === 'load' && cmd.videoId) {
        lastInjectedLoadRef.current = { videoId: cmd.videoId, at: Date.now() };
      }
      const json = JSON.stringify(cmd);
      webViewRef.current?.injectJavaScript(
        `if (window.__syncroomCommand) { window.__syncroomCommand(${json}); } true;`,
      );
    }, []);

    const flushPending = useCallback(() => {
      if (!isReadyRef.current) return;
      if (pendingLoadRef.current) {
        const loadCmd = pendingLoadRef.current;
        pendingLoadRef.current = null;
        if (pendingActionRef.current) {
          loadCmd.autoplay = pendingActionRef.current === 'play';
          pendingActionRef.current = null;
        }
        inject(loadCmd);
      } else if (pendingActionRef.current) {
        const action = pendingActionRef.current;
        pendingActionRef.current = null;
        inject({ type: action });
      }
      if (pendingSeekRef.current !== null) {
        const seconds = pendingSeekRef.current;
        pendingSeekRef.current = null;
        inject({ type: 'seek', seconds });
      }
    }, [inject]);

    useImperativeHandle(ref, () => ({
      loadVideo: (videoId, options) => {
        const cmd: PendingCommand = {
          type: 'load',
          videoId,
          autoplay: options?.autoplay ?? true,
          startSeconds: Math.max(0, options?.startSeconds ?? 0),
        };
        if (!isReadyRef.current) {
          pendingLoadRef.current = cmd;
          pendingActionRef.current = cmd.autoplay ? 'play' : 'pause';
          pendingSeekRef.current = null;
          return;
        }
        // Avoid double-loading the exact same video within 1.2s (e.g. flushPending + onReady)
        const last = lastInjectedLoadRef.current;
        if (last && last.videoId === videoId && Date.now() - last.at < 1200) {
          inject({ type: cmd.autoplay ? 'play' : 'pause' });
          return;
        }
        inject(cmd);
      },
      play: () => {
        if (!isReadyRef.current) {
          pendingActionRef.current = 'play';
          if (pendingLoadRef.current) pendingLoadRef.current.autoplay = true;
          return;
        }
        inject({ type: 'play' });
      },
      pause: () => {
        if (!isReadyRef.current) {
          pendingActionRef.current = 'pause';
          if (pendingLoadRef.current) pendingLoadRef.current.autoplay = false;
          return;
        }
        inject({ type: 'pause' });
      },
      seekTo: (seconds) => {
        if (!isReadyRef.current) {
          pendingSeekRef.current = Math.max(0, seconds);
          return;
        }
        inject({ type: 'seek', seconds: Math.max(0, seconds) });
      },
    }));

    const source = useMemo(() => ({ html: PLAYER_HTML, baseUrl: ORIGIN }), []);

    const handleReset = useCallback(() => {
      isReadyRef.current = false;
      onReset?.();
      setReloadKey((k) => k + 1);
    }, [onReset]);

    const handleMessage = useCallback(
      (event: WebViewMessageEvent) => {
        try {
          const msg = JSON.parse(event.nativeEvent.data) as {
            type: string;
            state?: YTLocalState;
            currentTime?: number;
            duration?: number;
            code?: number;
          };
          if (msg.type === 'ready') {
            isReadyRef.current = true;
            flushPending();
            onReady();
          } else if (msg.type === 'needsReload') {
            onNeedsReload?.();
          } else if (msg.type === 'state' && msg.state) {
            onStateChange(msg.state, msg.currentTime ?? 0, msg.duration ?? 0);
          } else if (msg.type === 'progress') {
            onProgress(msg.currentTime ?? 0, msg.duration ?? 0);
          } else if (msg.type === 'error') {
            onError(msg.code ?? 0);
          }
        } catch {
          // Ignore malformed bridge messages
        }
      },
      [flushPending, onReady, onNeedsReload, onStateChange, onProgress, onError],
    );

    return (
      <View style={[styles.container, fullscreen && styles.containerFullscreen]}>
        <SafeWebView
          key={reloadKey}
          ref={webViewRef}
          source={source}
          style={styles.webview}
          javaScriptEnabled
          domStorageEnabled
          thirdPartyCookiesEnabled
          mixedContentMode="always"
          allowsInlineMediaPlayback
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction={false}
          setSupportMultipleWindows={false}
          javaScriptCanOpenWindowsAutomatically={false}
          androidLayerType="hardware"
          originWhitelist={['*']}
          onMessage={handleMessage}
          onLoadEnd={flushPending}
          onRenderProcessGone={() => {
            handleReset();
          }}
          scrollEnabled={false}
        />
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 19,
    overflow: 'hidden',
    backgroundColor: colors.bgDeep,
  },
  containerFullscreen: {
    borderRadius: 0,
  },
  webview: {
    flex: 1,
    backgroundColor: colors.bgDeep,
  },
});
