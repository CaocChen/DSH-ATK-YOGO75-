/**
 * Browser half of the ATK YOGO 75 Pro bridge.
 *
 * - exposes the compact YOGO panel below the composer
 * - listens for the two dedicated keys while the DSH page is focused
 * - records the microphone, asks the official speech Remote to transcribe,
 *   and inserts the transcript into the original draft selection
 */

window.__ModuleLoader__.load({
  id: 'dsh-atk-yogo-75-pro',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useRef, useState } = React;

    const NS = 'atk-yogo-75-pro';
    const API = '/api/atk-yogo-75-pro';
    const SIZE = 6;
    const DEFAULT_PTT = 'F8';
    const DEFAULT_CANCEL = 'F9';

    const zh = {
      'state.idle': '待机',
      'state.coding': '编码中',
      'state.listening': '聆听中',
      'state.transcribing': '转写中',
      'state.success': '已插入',
      'state.sent': '已发送',
      'state.error': '出错了',
      brand: 'YOGO 75 Pro',
      'hardware.connected': '已连接',
      'hardware.sleeping': '已连接 · 省电休眠',
      'hardware.disconnected': '未检测到键盘',
      'hardware.loading': '正在连接…',
      'hardware.disabled': '点阵已关闭',
      'host.unreachable': '驱动桥接不可用',
      'battery.label': '键盘电量',
      'battery.charging': '充电中',
      'battery.unavailable': '电量不可用',
      'voice.disabled': '按住语音已关闭',
      'hold.prefix': '按住',
      'hold.suffix': '说话',
      'hold.suffix.send': '说话，松开即发送',
      trial: '按住试说',
      details: '设置',
      hideDetails: '收起',
      cancel: '取消',
      requesting: '正在打开麦克风…',
      recording: '正在聆听… 松开并发送',
      'recording.insert': '正在聆听… 松开结束',
      transcribing: '正在转写…',
      'success.inserted': '已插入草稿，不会自动发送。',
      'success.sent': '已发送当前草稿。',
      'err.empty': '没有识别到语音。',
      conflict: '草稿在录音期间发生了变化，转写文字尚未插入。',
      conflictRetry: '草稿又发生了变化，请再试一次。',
      insert: '插入文字',
      insertSend: '插入并发送',
      discard: '丢弃',
      dismiss: '关闭',
      'details.title': '使用方式与一次性设置',
      'details.1': '在 ATK HUB 的按键设置中，把 按键1（旋钮下方中间）设为 F8。',
      'details.2': '把 按键2（最下面）设为 F9；F9 在这里用于取消录音。默认的“显示桌面 / 锁屏”不适合按住说话。',
      'details.3': '保持 DSH 窗口聚焦。按住 按键1 说话，松开后文字会插入当前草稿并直接发送当前草稿。',
      'details.3.insertOnly': '保持 DSH 窗口聚焦。按住 按键1 说话，松开后文字会插入当前草稿，不会自动发送。',
      'details.4': '请启用官方「语音输入」插件并完成登录或本地模型准备；本插件复用它选择的识别服务，音频只会交给该服务。',
      'details.5': '请勿同时开启 ATK HUB 的“后台点阵播放/自定义点阵”。停用本插件会恢复接管前的屏幕配置。',
      'details.6': '也可以按住上面的「按住试说」，用鼠标测试完整流程。',
      'details.hardware': '点阵屏：',
      'details.voice': '语音识别：由官方「语音输入」插件提供',
      'details.trigger': '触发键：',
      'details.fps': '灯效刷新率：',
      'details.battery': '键盘电量：',
      'details.screenError': '屏幕错误：',
      'err.noSpeech': '未找到官方语音输入服务。请先在插件管理中启用「语音输入」。',
      'err.notConfigured': '语音输入尚未配置。请在「语音输入」插件详情中完成设置。',
      'err.signIn': '需要登录 DeepSeek 账号，或配置 DeepSeek API Key。',
      'err.unprepared': '本地语音模型尚未准备。请在「语音输入」插件详情中点击「下载并准备」。',
      'err.downloading': '语音模型正在下载，请稍候再试。',
      'err.failed': '语音识别服务准备失败。',
      'err.notReady': '语音识别服务尚未就绪，请稍候再试。',
      'err.micUnavailable': '此环境无法使用麦克风。',
      'err.micDenied': '麦克风权限被拒绝，请在浏览器或系统中允许访问。',
      'err.micMissing': '未找到可用的麦克风。',
      'err.micEmpty': '没有录到声音，请确认麦克风并稍长一点按住。',
      'err.micInterrupted': '麦克风中断了，请重新按住说话。',
      'err.micCancelled': '录音已取消。',
      'err.transcription': '语音转写失败：',
      'err.tooLarge': '录音超过了语音服务允许的大小。',
      'err.generic': '语音输入失败：',
      'err.catalog': '无法读取语音服务状态：',
      'err.busy': '语音会话尚未结束，请稍候。',
      'settings.navLabel': 'YOGO 75 Pro 键盘',
      'settings.title': 'ATK YOGO 75 Pro',
      'settings.description': '让点阵屏跟随 DSH 状态，并分别配置每种状态的动画和颜色。',
      'settings.loading': '正在读取设置…',
      'settings.loadError': '无法读取插件设置：',
      'settings.unavailable': '当前 profile 不支持保存设置。',
      'settings.saveError': '保存失败：',
      'settings.saved': '已保存并应用',
      'settings.unsaved': '有未保存的更改',
      'settings.save': '保存设置',
      'settings.saving': '正在保存…',
      'settings.reset': '恢复默认',
      'settings.retry': '重试',
      'settings.features': '功能开关',
      'settings.features.screen': '点阵状态显示',
      'settings.features.screenHint': '关闭后不再接管点阵屏，并恢复接管前的显示配置。',
      'settings.features.voice': '按住语音输入',
      'settings.features.voiceHint': '关闭后按键1和按键2不再触发录音与取消。',
      'settings.features.autoSend': '松开后自动发送',
      'settings.features.autoSendHint': '开启：转写文字插入草稿后立即发送；关闭：只插入草稿，等待手动发送。',
      'settings.states': '状态动画与颜色',
      'settings.statesHint': '每种状态独立选择一种动画和一个主色；预览就是 6×6 点阵的实际效果。',
      'settings.animation': '动画',
      'settings.color': '颜色',
      'settings.hex': '十六进制颜色',
      'settings.screenConnected': '点阵屏已连接',
      'settings.screenSleeping': '点阵屏已连接 · 省电休眠中',
      'settings.screenDisconnected': '未检测到点阵屏',
      'settings.screenDisabledStatus': '点阵显示已关闭',
      'settings.footerNote': '保存会写入当前 profile 的插件配置，并立即重新应用到键盘。',
      'settings.triggerNote': '触发键仍为按键1 / 按键2，必须在 ATK HUB 中分别映射到 F8 / F9。',
      'settings.state.idle.hint': '没有会话、等待输入时的待机状态。',
      'settings.state.coding.hint': 'DSH 正在执行任务。',
      'settings.state.listening.hint': '按住按键1，正在录音。',
      'settings.state.transcribing.hint': '录音已松开，正在等待语音识别结果。',
      'settings.state.success.hint': '转写完成，文字已插入或发送。',
      'settings.state.error.hint': '语音输入或任务执行出错。',
      'anim.idle.breathe': '呼吸光',
      'anim.idle.whale': '游动鲸鱼',
      'anim.idle.twinkle': '星点闪烁',
      'anim.idle.wave': '微波',
      'anim.idle.solid': '常亮',
      'anim.idle.off': '熄灭',
      'anim.coding.terminal': '滚动终端',
      'anim.coding.rain': '数据雨',
      'anim.coding.flow': '流水灯',
      'anim.coding.solid': '常亮',
      'anim.listening.orb': '流动光球',
      'anim.listening.wave': '声波',
      'anim.listening.rings': '扩散环',
      'anim.listening.solid': '常亮',
      'anim.transcribing.orbit': '轨道光球',
      'anim.transcribing.scan': '扫描线',
      'anim.transcribing.rings': '旋转环',
      'anim.transcribing.solid': '常亮',
      'anim.success.ripple': '波纹扩散',
      'anim.success.sparkle': '星光闪烁',
      'anim.success.solid': '常亮',
      'anim.success.off': '熄灭',
      'anim.error.cross': '警示 X',
      'anim.error.stripes': '警示条纹',
      'anim.error.blink': '频闪',
      'anim.error.solid': '常亮',
    };

    const en = {
      'state.idle': 'Idle',
      'state.coding': 'Coding',
      'state.listening': 'Listening',
      'state.transcribing': 'Transcribing',
      'state.success': 'Inserted',
      'state.sent': 'Sent',
      'state.error': 'Error',
      brand: 'YOGO 75 Pro',
      'hardware.connected': 'Connected',
      'hardware.sleeping': 'Connected · power saving',
      'hardware.disconnected': 'Keyboard not found',
      'hardware.loading': 'Connecting…',
      'hardware.disabled': 'Pixel screen off',
      'host.unreachable': 'Host bridge unavailable',
      'battery.label': 'Keyboard battery',
      'battery.charging': 'Charging',
      'battery.unavailable': 'Battery unavailable',
      'voice.disabled': 'Hold-to-talk disabled',
      'hold.prefix': 'Hold',
      'hold.suffix': 'to talk',
      'hold.suffix.send': 'to talk; release sends',
      trial: 'Hold to try',
      details: 'Setup',
      hideDetails: 'Hide',
      cancel: 'Cancel',
      requesting: 'Opening microphone…',
      recording: 'Listening… release to send',
      'recording.insert': 'Listening… release to finish',
      transcribing: 'Transcribing…',
      'success.inserted': 'Inserted into the draft. Nothing was sent.',
      'success.sent': 'Current draft sent.',
      'err.empty': 'No speech was recognized.',
      conflict: 'The draft changed while recording. The transcript has not been inserted.',
      conflictRetry: 'The draft changed again. Please try inserting once more.',
      insert: 'Insert text',
      insertSend: 'Insert and send',
      discard: 'Discard',
      dismiss: 'Dismiss',
      'details.title': 'Usage and one-time setup',
      'details.1': 'In ATK HUB key settings, map Button 1 (the middle key below the knob) to F8.',
      'details.2': 'Map Button 2 (the bottom key) to F9. This plugin uses F9 to cancel recording; the default desktop/lock actions are not suitable for push-to-talk.',
      'details.3': 'Keep the DSH window focused. Hold Button 1 to talk, then release; the transcript is inserted into the current draft and the current draft is sent.',
      'details.3.insertOnly': 'Keep the DSH window focused. Hold Button 1 to talk, then release; the transcript is inserted into the current draft and never auto-sent.',
      'details.4': 'Enable the official Voice Input plugin and finish sign-in or local model preparation. This plugin reuses its selected recognizer; audio goes only to that recognizer.',
      'details.5': 'Do not enable ATK HUB background/custom dot-screen playback at the same time. Disabling this plugin restores the screen configuration captured before takeover.',
      'details.6': 'You can also hold “Hold to try” above to test the whole flow with the mouse.',
      'details.hardware': 'Pixel screen: ',
      'details.voice': 'Speech recognition: provided by the official Voice Input plugin',
      'details.trigger': 'Triggers: ',
      'details.fps': 'Animation rate: ',
      'details.battery': 'Keyboard battery: ',
      'details.screenError': 'Screen error: ',
      'err.noSpeech': 'The official speech-input service was not found. Enable Voice Input in Plugins first.',
      'err.notConfigured': 'Voice input is not configured. Finish its setup in the Voice Input plugin details.',
      'err.signIn': 'Sign in to DeepSeek or configure a DeepSeek API key.',
      'err.unprepared': 'The local speech model is not prepared. Open Voice Input plugin details and choose “Download and prepare”.',
      'err.downloading': 'The speech model is still downloading. Try again shortly.',
      'err.failed': 'Speech recognition preparation failed.',
      'err.notReady': 'Speech recognition is not ready yet. Try again shortly.',
      'err.micUnavailable': 'A microphone is not available in this environment.',
      'err.micDenied': 'Microphone permission was denied. Allow it in the browser or system settings.',
      'err.micMissing': 'No usable microphone was found.',
      'err.micEmpty': 'No audio was captured. Check the microphone and hold the key a little longer.',
      'err.micInterrupted': 'The microphone was interrupted. Hold the key again to retry.',
      'err.micCancelled': 'Recording was cancelled.',
      'err.transcription': 'Transcription failed: ',
      'err.tooLarge': 'The recording is larger than the speech service allows.',
      'err.generic': 'Voice input failed: ',
      'err.catalog': 'Could not read speech service status: ',
      'err.busy': 'A voice session is still active. Please wait.',
      'settings.navLabel': 'YOGO 75 Pro keyboard',
      'settings.title': 'ATK YOGO 75 Pro',
      'settings.description': 'Let the pixel screen follow DSH states and configure each state’s animation and color.',
      'settings.loading': 'Loading settings…',
      'settings.loadError': 'Could not load plugin settings: ',
      'settings.unavailable': 'Settings cannot be saved in this profile.',
      'settings.saveError': 'Save failed: ',
      'settings.saved': 'Saved and applied',
      'settings.unsaved': 'Unsaved changes',
      'settings.save': 'Save settings',
      'settings.saving': 'Saving…',
      'settings.reset': 'Restore defaults',
      'settings.retry': 'Retry',
      'settings.features': 'Feature switches',
      'settings.features.screen': 'Pixel screen status display',
      'settings.features.screenHint': 'When off, this plugin releases the screen and restores the display configuration it replaced.',
      'settings.features.voice': 'Hold-to-talk voice input',
      'settings.features.voiceHint': 'When off, Button 1 and Button 2 no longer start recording or cancel a session.',
      'settings.features.autoSend': 'Send on release',
      'settings.features.autoSendHint': 'On: insert the transcript and send the draft immediately. Off: only insert it and wait for you to send.',
      'settings.states': 'State animations and colors',
      'settings.statesHint': 'Choose an animation and a primary color per state; the preview matches the 6×6 pixel output.',
      'settings.animation': 'Animation',
      'settings.color': 'Color',
      'settings.hex': 'Hex color',
      'settings.screenConnected': 'Pixel screen connected',
      'settings.screenSleeping': 'Pixel screen connected · power saving',
      'settings.screenDisconnected': 'Pixel screen not found',
      'settings.screenDisabledStatus': 'Pixel screen display is off',
      'settings.footerNote': 'Saving writes this plugin’s config in the current profile and immediately reapplies it to the keyboard.',
      'settings.triggerNote': 'The triggers remain Button 1 / Button 2; map them to F8 / F9 in ATK HUB.',
      'settings.state.idle.hint': 'Waiting for input with no active work.',
      'settings.state.coding.hint': 'DSH is running a task.',
      'settings.state.listening.hint': 'Button 1 is held and recording is active.',
      'settings.state.transcribing.hint': 'The key was released and speech recognition is pending.',
      'settings.state.success.hint': 'Transcription finished; the text was inserted or sent.',
      'settings.state.error.hint': 'Voice input or a task reported an error.',
      'anim.idle.breathe': 'Breathing glow',
      'anim.idle.whale': 'Swimming whale',
      'anim.idle.twinkle': 'Twinkling stars',
      'anim.idle.wave': 'Gentle waves',
      'anim.idle.solid': 'Solid',
      'anim.idle.off': 'Off',
      'anim.coding.terminal': 'Scrolling terminal',
      'anim.coding.rain': 'Data rain',
      'anim.coding.flow': 'Comet flow',
      'anim.coding.solid': 'Solid',
      'anim.listening.orb': 'Flowing orb',
      'anim.listening.wave': 'Sound bars',
      'anim.listening.rings': 'Expanding rings',
      'anim.listening.solid': 'Solid',
      'anim.transcribing.orbit': 'Orbiting orb',
      'anim.transcribing.scan': 'Scan line',
      'anim.transcribing.rings': 'Rotating rings',
      'anim.transcribing.solid': 'Solid',
      'anim.success.ripple': 'Ripple',
      'anim.success.sparkle': 'Sparkles',
      'anim.success.solid': 'Solid',
      'anim.success.off': 'Off',
      'anim.error.cross': 'Warning X',
      'anim.error.stripes': 'Hazard stripes',
      'anim.error.blink': 'Strobe',
      'anim.error.solid': 'Solid',
    };

    class VoiceError extends Error {
      constructor(code, detail) {
        super(code);
        this.name = 'VoiceError';
        this.code = code;
        this.detail = detail;
      }
    }

    class CaptureError extends Error {
      constructor(kind) {
        super(kind);
        this.name = 'CaptureError';
        this.kind = kind;
      }
    }

    function encodeWave(samples) {
      const bytes = new Uint8Array(44 + samples.length * 2);
      const view = new DataView(bytes.buffer);
      const text = (at, value) => {
        for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i);
      };
      text(0, 'RIFF');
      view.setUint32(4, bytes.length - 8, true);
      text(8, 'WAVE');
      text(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, 16000, true);
      view.setUint32(28, 32000, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      text(36, 'data');
      view.setUint32(40, samples.length * 2, true);
      for (let i = 0; i < samples.length; i++) {
        const value = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(44 + i * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
      }
      return bytes;
    }

    function audioBase64(bytes) {
      let text = '';
      for (let i = 0; i < bytes.length; i += 8192) {
        text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      return btoa(text);
    }

    /** Minimal microphone recorder matching the official speech Remote's WAV input. */
    class VoiceRecording {
      constructor() {
        this.stream = undefined;
        this.recorder = undefined;
        this.context = undefined;
        this.chunks = [];
        this.lifetime = new AbortController();
        this.disposal = undefined;
      }

      async start(onError) {
        if (typeof MediaRecorder === 'undefined') throw new CaptureError('unavailable');
        const media = navigator && navigator.mediaDevices;
        if (!media || typeof media.getUserMedia !== 'function') throw new CaptureError('unavailable');
        let stream;
        try {
          stream = await media.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
            video: false,
          });
        } catch (error) {
          if (error && error.name === 'NotAllowedError') throw new CaptureError('permission');
          if (error && (error.name === 'NotFoundError' || error.name === 'OverconstrainedError')) {
            throw new CaptureError('deviceMissing');
          }
          throw error;
        }
        if (this.lifetime.signal.aborted) {
          stream.getTracks().forEach(track => track.stop());
          throw new CaptureError('cancelled');
        }
        this.stream = stream;
        try {
          this.context = new AudioContext();
          for (const track of stream.getTracks()) {
            track.addEventListener('ended', () => {
              if (this.lifetime.signal.aborted) return;
              void this.dispose().catch(() => {});
              try { onError?.(new CaptureError('interrupted')); } catch { /* handled by caller */ }
            }, { signal: this.lifetime.signal });
          }
          this.recorder = new MediaRecorder(stream);
          this.recorder.ondataavailable = event => {
            if (!this.lifetime.signal.aborted && event.data && event.data.size > 0) this.chunks.push(event.data);
          };
          this.recorder.onerror = () => {
            if (this.lifetime.signal.aborted) return;
            void this.dispose().catch(() => {});
            try { onError?.(new CaptureError('interrupted')); } catch { /* handled by caller */ }
          };
          this.recorder.start();
        } catch (error) {
          await this.dispose().catch(() => {});
          throw error;
        }
      }

      async stop(maxDurationSeconds) {
        const recorder = this.recorder;
        const context = this.context;
        if (!recorder || !context || recorder.state !== 'recording') {
          await this.dispose().catch(() => {});
          throw new CaptureError('empty');
        }
        try {
          await new Promise((resolve, reject) => {
            recorder.onstop = () => resolve();
            recorder.onerror = () => reject(new CaptureError('empty'));
            recorder.stop();
          });
          this.stream?.getTracks().forEach(track => track.stop());
          this.lifetime.signal.throwIfAborted();
          const blob = new Blob(this.chunks, { type: recorder.mimeType });
          if (blob.size === 0) throw new CaptureError('empty');
          const decoded = await context.decodeAudioData(await blob.arrayBuffer());
          this.lifetime.signal.throwIfAborted();
          const seconds = Math.max(0, Math.min(decoded.duration, maxDurationSeconds || 120));
          const offline = new OfflineAudioContext(1, Math.max(1, Math.floor(seconds * 16000)), 16000);
          const source = offline.createBufferSource();
          source.buffer = decoded;
          source.connect(offline.destination);
          source.start();
          const resampled = await offline.startRendering();
          this.lifetime.signal.throwIfAborted();
          return encodeWave(resampled.getChannelData(0));
        } finally {
          await this.dispose().catch(() => {});
        }
      }

      dispose() {
        if (!this.disposal) this.disposal = this._release();
        return this.disposal;
      }

      async _release() {
        this.lifetime.abort(new CaptureError('cancelled'));
        if (this.recorder && this.recorder.state === 'recording') {
          try { this.recorder.stop(); } catch { /* already stopping */ }
        }
        try { this.stream?.getTracks().forEach(track => track.stop()); } catch { /* already gone */ }
        this.stream = undefined;
        this.recorder = undefined;
        this.chunks = [];
        const context = this.context;
        this.context = undefined;
        try {
          if (context && context.state !== 'closed') await context.close();
        } catch { /* context may already be closed */ }
      }
    }

    function readinessProblem(provider) {
      if (!provider) return { code: 'notConfigured', detail: '' };
      const phase = provider.preparation && provider.preparation.phase;
      if (phase === 'ready' || phase === 'standby' || phase === 'waking') return null;
      if (phase === 'unavailable') return { code: 'signIn', detail: '' };
      if (phase === 'unprepared') return { code: 'unprepared', detail: '' };
      if (phase === 'downloading') return { code: 'downloading', detail: '' };
      if (phase === 'failed') {
        return { code: 'failed', detail: provider.preparation && provider.preparation.message ? String(provider.preparation.message) : '' };
      }
      return { code: 'notReady', detail: '' };
    }

    // BEGIN preview engine — generated from lib/animations.js. Keep in sync.
    /**
     * Procedural 6×6 RGB animations for the ATK YOGO 75 Pro pixel screen.
     * A frame is 36 pixels in row-major RGB order: 108 bytes, top-left first.
     *
     * Every state has a small animation registry and a configurable primary color.
     * `renderFrame(state, elapsedMs, visual)` is pure; the browser preview uses the
     * same registry and formulas.
     */

    const SCREEN_SIZE = 6;
    const FRAME_BYTES = SCREEN_SIZE * SCREEN_SIZE * 3;
    const DISPLAY_STATES = Object.freeze([
      'idle', 'coding', 'listening', 'transcribing', 'success', 'error',
    ]);
    /** The host keeps the success flash for this long; the preview loops the same pulse. */
    const SUCCESS_FLASH_MS = 1_250;

    const STATE_VISUAL_DEFAULTS = Object.freeze({
      idle: Object.freeze({ animation: 'whale', color: '#4d6bfe' }),
      coding: Object.freeze({ animation: 'terminal', color: '#f03a22' }),
      listening: Object.freeze({ animation: 'orb', color: '#9b4dff' }),
      transcribing: Object.freeze({ animation: 'orbit', color: '#4a70ff' }),
      success: Object.freeze({ animation: 'ripple', color: '#32d38a' }),
      error: Object.freeze({ animation: 'cross', color: '#ff3529' }),
    });

    const STATE_ANIMATION_IDS = Object.freeze({
      idle: Object.freeze(['whale', 'breathe', 'twinkle', 'wave', 'solid', 'off']),
      coding: Object.freeze(['terminal', 'rain', 'flow', 'solid']),
      listening: Object.freeze(['orb', 'wave', 'rings', 'solid']),
      transcribing: Object.freeze(['orbit', 'scan', 'rings', 'solid']),
      success: Object.freeze(['ripple', 'sparkle', 'solid', 'off']),
      error: Object.freeze(['cross', 'stripes', 'blink', 'solid']),
    });

    const clamp = (value, low = 0, high = 255) => Math.max(low, Math.min(high, value));
    const clampByte = value => Math.round(clamp(value));
    const gaussian = (value, width) => Math.exp(-(value * value) / (width * width));

    function normalizeHexColor(value, fallback = '#ffffff') {
      if (typeof value === 'string') {
        const match = /^#?([0-9a-f]{6})$/i.exec(value.trim());
        if (match) return `#${match[1].toLowerCase()}`;
      }
      return normalizeHexColor(fallback, '#ffffff');
    }

    function isAnimationAllowed(state, animation) {
      return typeof animation === 'string'
        && (STATE_ANIMATION_IDS[state] || STATE_ANIMATION_IDS.idle).includes(animation);
    }

    /** Normalize one state's visual settings, filling any omitted field from its default. */
    function normalizeVisualState(state, raw) {
      const key = Object.prototype.hasOwnProperty.call(STATE_VISUAL_DEFAULTS, state) ? state : 'idle';
      const fallback = STATE_VISUAL_DEFAULTS[key];
      const value = raw && typeof raw === 'object' ? raw : {};
      return {
        animation: isAnimationAllowed(key, value.animation) ? value.animation : fallback.animation,
        color: normalizeHexColor(value.color, fallback.color),
      };
    }

    function hexToRgb(hex) {
      const normalized = normalizeHexColor(hex);
      return [
        parseInt(normalized.slice(1, 3), 16),
        parseInt(normalized.slice(3, 5), 16),
        parseInt(normalized.slice(5, 7), 16),
      ];
    }

    function rgbToHsl([r, g, b]) {
      const rr = r / 255, gg = g / 255, bb = b / 255;
      const max = Math.max(rr, gg, bb), min = Math.min(rr, gg, bb);
      const l = (max + min) / 2;
      if (max === min) return [0, 0, l];
      const d = max - min;
      const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      let h;
      if (max === rr) h = ((gg - bb) / d + (gg < bb ? 6 : 0));
      else if (max === gg) h = (bb - rr) / d + 2;
      else h = (rr - gg) / d + 4;
      return [h * 60, s, l];
    }

    function hslToRgb([h, s, l]) {
      const c = (1 - Math.abs(2 * l - 1)) * s;
      const hp = (((h % 360) + 360) % 360) / 60;
      const x = c * (1 - Math.abs((hp % 2) - 1));
      let r = 0, g = 0, b = 0;
      if (hp < 1) [r, g, b] = [c, x, 0];
      else if (hp < 2) [r, g, b] = [x, c, 0];
      else if (hp < 3) [r, g, b] = [0, c, x];
      else if (hp < 4) [r, g, b] = [0, x, c];
      else if (hp < 5) [r, g, b] = [x, 0, c];
      else [r, g, b] = [c, 0, x];
      const m = l - c / 2;
      return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
    }

    function shiftHue(rgb, degrees) {
      const [h, s, l] = rgbToHsl(rgb);
      return hslToRgb([h + degrees, s, l]);
    }

    function mix(a, b, weight) {
      const w = clamp(weight, 0, 1);
      return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];
    }

    const scale = (rgb, factor) => [rgb[0] * factor, rgb[1] * factor, rgb[2] * factor];
    const background = (rgb, factor = 0.033) => [1 + rgb[0] * factor, 1 + rgb[1] * factor, 1 + rgb[2] * factor];

    function setPixel(out, x, y, r, g, b) {
      const i = (y * SCREEN_SIZE + x) * 3;
      out[i] = clampByte(r);
      out[i + 1] = clampByte(g);
      out[i + 2] = clampByte(b);
    }

    function setRgb(out, x, y, rgb) {
      setPixel(out, x, y, rgb[0], rgb[1], rgb[2]);
    }

    function forEachPixel(callback) {
      for (let y = 0; y < SCREEN_SIZE; y++) {
        for (let x = 0; x < SCREEN_SIZE; x++) callback(x, y);
      }
    }

    /* ---------- shared primitives ---------- */

    function renderSolid(out, color) {
      const rgb = scale(color, 0.86);
      forEachPixel((x, y) => setRgb(out, x, y, rgb));
    }

    function renderBlack(out) {
      forEachPixel((x, y) => setPixel(out, x, y, 0, 0, 0));
    }

    /* ---------- idle ---------- */

    const WHALE_BODY = Object.freeze([
      Object.freeze([2, 3]),          // rounded back / small dorsal hump
      Object.freeze([1, 2, 3]),       // upper body
      Object.freeze([0, 2, 3]),       // head and body; x=1 is the dark eye
      Object.freeze([1, 2, 3]),       // lower body
      Object.freeze([2, 3]),          // belly
    ]);

    /**
     * A tiny DeepSeek-blue humpback inspired by the ASCII Whale plugin: rounded
     * head, plump body, fluted tail and a little blowhole spout. It drifts one
     * column, bobs between two rows and flaps its tail so it reads as swimming
     * even on a 6×6 matrix.
     */
    function renderWhale(out, t, color) {
      const bg = background(color, 0.018);
      forEachPixel((x, y) => setRgb(out, x, y, bg));

      const drift = Math.round((Math.sin(t * 1.15 + 0.8) + 1) / 2);
      const bob = Math.sin(t * 1.45 + 0.3) > 0.25 ? 1 : 0;
      const tailShift = Math.round(Math.sin(t * 4.6));
      const highlight = mix(color, [237, 246, 255], 0.38);
      const light = mix(color, [237, 246, 255], 0.16);
      const mid = mix(color, [255, 255, 255], 0.06);
      const shade = [highlight, light, mid, scale(color, 0.9), scale(color, 0.76)];

      for (let y = 0; y < WHALE_BODY.length; y++) {
        for (const x of WHALE_BODY[y]) setRgb(out, drift + x, y + bob, shade[y]);
      }
      // Tail root stays attached at row 2; the paired flukes sweep one row up
      // and down around it.
      for (const ty of [1, 2, 3]) {
        const tailShade = ty === 1 ? light : ty === 2 ? mid : scale(color, 0.9);
        setRgb(out, drift + 4, ty + tailShift + bob, tailShade);
      }
      setRgb(out, drift + 4, 2 + bob, mid);

      // Blowhole spout: a short bright puff above the head.
      const puff = Math.pow(Math.max(0, Math.sin(t * 2.2 + 0.4)), 6);
      if (puff > 0.12) {
        const bright = mix(color, [224, 239, 255], 0.5);
        setRgb(out, drift + 1, 0, mix(bg, bright, Math.min(1, puff * 1.35)));
      }

      // A slow wake bubble trails behind the tail when there is a free column.
      if (drift === 0) {
        const wake = 0.22 + 0.22 * Math.sin(t * 2.7 + 1.1);
        if (wake > 0.1) setRgb(out, 5, 5, mix(bg, light, wake));
      }
    }

    function renderBreathe(out, t, color) {
      const breath = 0.5 + 0.5 * Math.sin(t * 1.7);
      const pulse = 0.16 + 0.84 * breath;
      forEachPixel((x, y) => {
        const dx = x - 2.5, dy = y - 2.5;
        const glow = Math.exp(-(dx * dx + dy * dy) / 2.7);
        const amount = 0.035 + glow * pulse * 0.62;
        setRgb(out, x, y, [1 + color[0] * amount, 2 + color[1] * amount, 3 + color[2] * amount]);
      });
    }

    const TWINKLE_STARS = Object.freeze([
      [0, 1, 0.0], [3, 0, 1.1], [5, 2, 2.4], [1, 4, 0.7], [4, 3, 3.2], [2, 5, 1.8], [5, 5, 2.8],
    ]);

    function renderTwinkle(out, t, color, speed = 1) {
      const base = scale(color, 0.055);
      forEachPixel((x, y) => setRgb(out, x, y, [base[0] + 1, base[1] + 1, base[2] + 2]));
      const bright = mix(color, [255, 255, 255], 0.34);
      for (const [x, y, offset] of TWINKLE_STARS) {
        const pulse = Math.pow(0.5 + 0.5 * Math.sin(t * (1.8 + (offset % 1.1)) * speed + offset), 3);
        const rgb = mix(base, bright, pulse);
        setRgb(out, x, y, rgb);
      }
    }

    function renderGentleWave(out, t, color) {
      forEachPixel((x, y) => {
        const wave = Math.pow(0.5 + 0.5 * Math.sin((x + y * 0.7) * 0.85 - t * 1.9), 2.1);
        const amount = 0.055 + 0.6 * wave;
        setRgb(out, x, y, [1 + color[0] * amount, 2 + color[1] * amount, 3 + color[2] * amount]);
      });
    }

    /* ---------- coding ---------- */

    const TERMINAL_CYCLE_MS = 640;
    const TERMINAL_TYPE_FRACTION = 0.62;
    const TERMINAL_CURSOR_BLINK_MS = 150;
    const TERMINAL_LINE_LENGTHS = Object.freeze([6, 5, 4, 6, 3, 5, 6, 4, 5, 2, 6, 5, 4, 6, 3, 5]);
    const TERMINAL_ROW_BRIGHTNESS = [0.78, 0.83, 0.88, 0.93, 0.97, 1.0];

    function terminalLineLength(index) {
      const count = TERMINAL_LINE_LENGTHS.length;
      return TERMINAL_LINE_LENGTHS[((index % count) + count) % count];
    }

    /** ATK HUB "终端"-style red log: lines type in, then the whole log scrolls up. */
    function renderTerminal(out, t, color) {
      const milliseconds = t * 1000;
      const cycle = Math.floor(milliseconds / TERMINAL_CYCLE_MS);
      const phase = (milliseconds % TERMINAL_CYCLE_MS) / TERMINAL_CYCLE_MS;
      const targetLength = terminalLineLength(cycle);
      const typed = phase < TERMINAL_TYPE_FRACTION
        ? Math.min(targetLength, Math.floor(phase * targetLength / TERMINAL_TYPE_FRACTION + 1e-9))
        : targetLength;
      const cursorColumn = Math.min(5, typed);
      const cursorOn = phase < TERMINAL_TYPE_FRACTION
        || Math.floor(milliseconds / TERMINAL_CURSOR_BLINK_MS) % 2 === 0;
      const cursor = mix(color, [255, 255, 255], 0.58);
      const bg = background(color, 0.03);
      forEachPixel((x, y) => {
        const barLength = y < 5 ? terminalLineLength(cycle - 5 + y) : typed;
        if (x < barLength) setRgb(out, x, y, scale(color, TERMINAL_ROW_BRIGHTNESS[y]));
        else if (y === SCREEN_SIZE - 1 && x === cursorColumn && cursorOn) setRgb(out, x, y, cursor);
        else setRgb(out, x, y, bg);
      });
    }

    /** Old diagonal comet flow, now tinted by the state's primary color. */
    function renderFlow(out, t, color) {
      const phase = (t / 2.4) % 1;
      const bg = background(color, 0.035);
      const highlight = mix(color, [255, 255, 255], 0.28);
      forEachPixel((x, y) => {
        const travel = (x * 0.72 + y * 0.28) / 5;
        const p = (travel - phase + 1) % 1;
        const distance = Math.min(p, 1 - p);
        const halo = gaussian(distance, 0.23);
        const head = gaussian(distance, 0.085);
        const tail = p > 0.64 ? Math.pow((p - 0.64) / 0.36, 1.9) : 0;
        const sparkle = 0.88 + 0.12 * Math.sin(t * 3.1 + x * 1.7 + y * 0.9);
        const amount = Math.min(1, 0.1 * halo + 0.55 * tail + 0.95 * head) * sparkle;
        const accent = head * 0.24 * sparkle;
        setRgb(out, x, y, [
          bg[0] + color[0] * amount + (highlight[0] - color[0]) * accent,
          bg[1] + color[1] * amount + (highlight[1] - color[1]) * accent,
          bg[2] + color[2] * amount + (highlight[2] - color[2]) * accent,
        ]);
      });
    }

    /** Columns of falling bright droplets — terminal data rain. */
    function renderRain(out, t, color) {
      const bg = background(color, 0.025);
      forEachPixel((x, y) => setRgb(out, x, y, bg));
      const highlight = mix(color, [255, 255, 255], 0.45);
      for (let x = 0; x < SCREEN_SIZE; x++) {
        const speed = 2.0 + (x % 3) * 0.42;
        const head = ((t * speed + x * 1.37) % 8) - 1;
        for (let y = 0; y < SCREEN_SIZE; y++) {
          const behind = head - y;
          if (behind < 0 || behind > 3.5) continue;
          const tail = behind <= 0.65 ? 1 : Math.pow(1 - (behind - 0.65) / 2.9, 1.55);
          const rgb = mix(scale(color, Math.max(0.15, 0.9 - behind * 0.22)), highlight, behind <= 0.65 ? 0.65 : 0);
          setRgb(out, x, y, [
            bg[0] + rgb[0] * tail,
            bg[1] + rgb[1] * tail,
            bg[2] + rgb[2] * tail,
          ]);
        }
      }
    }

    /* ---------- listening / transcribing ---------- */

    function renderOrb(out, t, color, variant) {
      const listening = variant === 'listening';
      const phase = listening ? t : t * 1.9 + 1.7;
      const directions = listening ? [1.35, -1.05, 0.82] : [1.9, -1.55, 1.35];
      const baseAngles = listening ? [0.2, 2.35, 4.5] : [1.3, 3.5, 5.4];
      const radii = listening
        ? [0.95 + 0.28 * Math.sin(t * 1.8), 0.86 + 0.25 * Math.sin(t * 1.5 + 1.2), 0.92 + 0.25 * Math.cos(t * 1.7)]
        : [0.95 + 0.22 * Math.sin(t * 2.4), 0.9 + 0.2 * Math.cos(t * 2.1), 0.88 + 0.24 * Math.sin(t * 2.7 + 1.4)];
      const palettes = listening
        ? [shiftHue(color, -42), color, shiftHue(color, 50)]
        : [shiftHue(color, -30), color, shiftHue(color, 36)];
      const lobes = palettes.map((lobeColor, i) => ({
        x: 2.5 + radii[i] * Math.cos(baseAngles[i] + directions[i] * phase),
        y: 2.5 + radii[i] * Math.sin(baseAngles[i] + directions[i] * phase),
        color: lobeColor,
      }));
      const breath = listening ? 0.9 + 0.1 * Math.sin(t * 2.8) : 0.86 + 0.14 * Math.sin(t * 4.6);
      const swirl = listening ? 0.26 : 0.34;
      const bg = background(color, 0.03);
      forEachPixel((x, y) => {
        const dx = x - 2.5, dy = y - 2.5;
        const r = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const orb = 1 / (1 + Math.exp((r - 2.72) * 3.6));
        let sumR = 0, sumG = 0, sumB = 0;
        for (const lobe of lobes) {
          const weight = Math.exp(-((x - lobe.x) ** 2 + (y - lobe.y) ** 2) / 1.05);
          sumR += weight * lobe.color[0];
          sumG += weight * lobe.color[1];
          sumB += weight * lobe.color[2];
        }
        const ripple = 0.5 + 0.5 * Math.sin(angle * 3 + r * 1.9 - phase * 2.2);
        const center = Math.exp(-(r * r) / 3.1);
        const core = center * (listening ? 0.72 : 1.05);
        sumR = sumR * (1 - swirl) + (sumR * 0.38 + 255 * 0.38) * ripple * swirl + core * 105;
        sumG = sumG * (1 - swirl) + (sumG * 0.38 + 255 * 0.38) * ripple * swirl + core * 140;
        sumB = sumB * (1 - swirl) + (sumB * 0.38 + 255 * 0.38) * ripple * swirl + core * 190;
        const R = 255 * (1 - Math.exp(-(sumR * breath) / 235));
        const G = 255 * (1 - Math.exp(-(sumG * breath) / 235));
        const B = 255 * (1 - Math.exp(-(sumB * breath) / 235));
        setPixel(out, x, y, bg[0] + R * orb, bg[1] + G * orb, bg[2] + B * orb);
      });
      if (!listening) {
        const satellite = Math.max(0, Math.min(SCREEN_SIZE - 1, Math.round(2.5 + 2.0 * Math.cos(t * 4.3))));
        const satelliteY = Math.max(0, Math.min(SCREEN_SIZE - 1, Math.round(2.5 + 2.0 * Math.sin(t * 4.3))));
        const dot = mix(color, [255, 255, 255], 0.68);
        const i = (satelliteY * SCREEN_SIZE + satellite) * 3;
        out[i] = clampByte(Math.max(out[i], dot[0]));
        out[i + 1] = clampByte(Math.max(out[i + 1], dot[1]));
        out[i + 2] = clampByte(Math.max(out[i + 2], dot[2]));
      }
    }

    /** Audio equalizer bars rising from the bottom edge. */
    function renderBars(out, t, color) {
      const bg = background(color, 0.035);
      const highlight = mix(color, [255, 255, 255], 0.32);
      forEachPixel((x, y) => setRgb(out, x, y, bg));
      for (let x = 0; x < SCREEN_SIZE; x++) {
        const wave = 0.5 + 0.5 * Math.sin(t * 4.4 + x * 0.95 + 0.6 * Math.sin(t * 2.0 + x * 1.7));
        const height = 1.15 + 3.3 * wave;
        for (let y = 0; y < SCREEN_SIZE; y++) {
          const amount = clamp(height - (5 - y), 0, 1);
          if (amount <= 0) continue;
          const rgb = amount >= 0.8 ? mix(color, highlight, (amount - 0.8) * 1.7) : scale(color, 0.86 + 0.14 * amount);
          setRgb(out, x, y, [bg[0] + rgb[0] * amount, bg[1] + rgb[1] * amount, bg[2] + rgb[2] * amount]);
        }
      }
    }

    /** Concentric ripple rings; `fast` adds a rotating hot spot for transcription. */
    function renderRings(out, t, color, fast = false) {
      const bg = background(color, 0.03);
      const highlight = mix(color, [255, 255, 255], 0.38);
      forEachPixel((x, y) => {
        const dx = x - 2.5, dy = y - 2.5;
        const d = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const speed = fast ? 5.4 : 3.5;
        const wave = Math.pow(Math.max(0, Math.sin(d * (fast ? 2.6 : 2.2) - t * speed + (fast ? angle : 0))), 1.8);
        const mask = 1 / (1 + Math.exp((d - 3.05) * 3.6));
        const center = Math.exp(-(d * d) / (fast ? 1.2 : 1.8)) * (0.25 + 0.2 * Math.sin(t * 3.4));
        const amount = (wave * 0.95 + center) * mask;
        const rgb = mix(scale(color, 0.92), highlight, Math.min(0.9, amount * 0.72));
        const shade = fast ? 0.72 + 0.2 * Math.sin(angle + t * 2.2) : 0.82 + 0.15 * Math.sin(angle * 2 - t);
        setRgb(out, x, y, [
          bg[0] + rgb[0] * amount * shade,
          bg[1] + rgb[1] * amount * shade,
          bg[2] + rgb[2] * amount * shade,
        ]);
      });
      if (fast) {
        const sx = Math.max(0, Math.min(5, Math.round(2.5 + 2.05 * Math.cos(t * 3.7))));
        const sy = Math.max(0, Math.min(5, Math.round(2.5 + 2.05 * Math.sin(t * 3.7))));
        setRgb(out, sx, sy, mix(color, [255, 255, 255], 0.82));
      }
    }

    /** A horizontal scan bar travelling down the panel with a short fading trail. */
    function renderScan(out, t, color) {
      const bg = background(color, 0.03);
      const highlight = mix(color, [255, 255, 255], 0.5);
      const pos = ((t * 2.25) % 7.4) - 0.9;
      forEachPixel((x, y) => {
        const ahead = pos - y;
        let amount = 0;
        if (ahead >= 0) {
          amount = Math.exp(-(ahead * ahead) / 0.75);
          if (ahead > 1.0) amount = Math.max(amount, 0.32 * Math.exp(-Math.pow((ahead - 1) / 1.8, 2)));
        }
        const rgb = mix(scale(color, 0.85), highlight, Math.min(1, amount * 0.75));
        setRgb(out, x, y, [bg[0] + rgb[0] * amount, bg[1] + rgb[1] * amount, bg[2] + rgb[2] * amount]);
      });
    }

    /* ---------- success / error ---------- */

    function renderRipple(out, t, color) {
      // The real state is a one-shot flash that lives for SUCCESS_FLASH_MS. Loop
      // that same window here so the settings card keeps demonstrating the
      // animation instead of freezing on its faded-out end frame.
      const cycle = SUCCESS_FLASH_MS / 1000;
      const time = ((t % cycle) + cycle) % cycle;
      const progress = Math.min(1, time / 0.95);
      const radius = 0.45 + 3.35 * progress;
      const fade = 1 - Math.max(0, Math.min(1, (time - 0.82) / 0.55));
      const bg = background(color, 0.035);
      const highlight = mix(color, [255, 255, 255], 0.2);
      forEachPixel((x, y) => {
        const d = Math.hypot(x - 2.5, y - 2.5);
        const ring = gaussian(d - radius, 0.58) * fade;
        const afterglow = gaussian(d, 2.1) * (1 - progress) * 0.62 * fade;
        const rgb = mix(scale(color, 0.82), highlight, ring * 0.5);
        setRgb(out, x, y, [
          bg[0] + rgb[0] * (ring + afterglow * 0.75),
          bg[1] + rgb[1] * (ring + afterglow * 0.75),
          bg[2] + rgb[2] * (ring + afterglow * 0.75),
        ]);
      });
    }

    function renderCross(out, t, color) {
      const pulse = 0.62 + 0.38 * Math.pow(0.5 + 0.5 * Math.sin(t * 9.5), 0.7);
      const bg = background(color, 0.04);
      forEachPixel((x, y) => {
        const onX = x === y || x + y === SCREEN_SIZE - 1;
        const edge = x === 0 || y === 0 || x === 5 || y === 5;
        if (onX) {
          setRgb(out, x, y, [
            color[0] * pulse + bg[0],
            color[1] * pulse + bg[1],
            color[2] * pulse + bg[2],
          ]);
        } else {
          const dim = edge ? 0.08 : 0.03;
          setRgb(out, x, y, [bg[0] * (1 + dim * 2) * pulse, bg[1] * (1 + dim * 2) * pulse, bg[2] * (1 + dim * 2) * pulse]);
        }
      });
    }

    /** Moving diagonal hazard stripes. */
    function renderStripes(out, t, color) {
      const pulse = 0.58 + 0.42 * Math.pow(0.5 + 0.5 * Math.sin(t * 7.5), 1.4);
      const bg = background(color, 0.035);
      const shift = Math.floor(t * 5.2);
      forEachPixel((x, y) => {
        if ((x + y + shift) % 3 === 0) setRgb(out, x, y, scale(color, pulse));
        else setRgb(out, x, y, [bg[0] + 2, bg[1] + 2, bg[2] + 2]);
      });
    }

    /** Whole-panel attention flash; keeps a dim visible base between flashes. */
    function renderBlink(out, t, color) {
      const gate = Math.floor(t * 5.3) % 2 === 0 ? 1 : 0.1;
      const bg = background(color, 0.03);
      forEachPixel((x, y) => setRgb(out, x, y, [
        bg[0] + color[0] * 0.9 * gate,
        bg[1] + color[1] * 0.9 * gate,
        bg[2] + color[2] * 0.9 * gate,
      ]));
    }

    /**
     * Draw one frame for a display state.
     * @param {string} state - one of DISPLAY_STATES.
     * @param {number} elapsedMs - milliseconds since the state became active.
     * @param {{animation?: string, color?: string}} [visual] - per-state animation and color.
     * @returns {Uint8Array} 108 RGB bytes.
     */
    function renderFrame(state, elapsedMs = 0, visual = {}) {
      const out = new Uint8Array(FRAME_BYTES);
      const key = Object.prototype.hasOwnProperty.call(STATE_VISUAL_DEFAULTS, state) ? state : 'idle';
      const normalized = normalizeVisualState(key, visual);
      const color = hexToRgb(normalized.color);
      const t = Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0) / 1000;
      const animation = normalized.animation;
      if (animation === 'off') renderBlack(out);
      else if (animation === 'solid') renderSolid(out, color);
      else if (key === 'idle') {
        if (animation === 'whale') renderWhale(out, t, color);
        else if (animation === 'twinkle') renderTwinkle(out, t, color);
        else if (animation === 'wave') renderGentleWave(out, t, color);
        else renderBreathe(out, t, color);
      } else if (key === 'coding') {
        if (animation === 'rain') renderRain(out, t, color);
        else if (animation === 'flow') renderFlow(out, t, color);
        else renderTerminal(out, t, color);
      } else if (key === 'listening') {
        if (animation === 'wave') renderBars(out, t, color);
        else if (animation === 'rings') renderRings(out, t, color, false);
        else renderOrb(out, t, color, 'listening');
      } else if (key === 'transcribing') {
        if (animation === 'scan') renderScan(out, t, color);
        else if (animation === 'rings') renderRings(out, t, color, true);
        else renderOrb(out, t, color, 'transcribing');
      } else if (key === 'success') {
        if (animation === 'sparkle') renderTwinkle(out, t, color, 1.9);
        else renderRipple(out, t, color);
      } else if (key === 'error') {
        if (animation === 'stripes') renderStripes(out, t, color);
        else if (animation === 'blink') renderBlink(out, t, color);
        else renderCross(out, t, color);
      }
      return out;
    }

    /** Human-readable labels used by diagnostics and tests. */
    const DISPLAY_LABELS = Object.freeze({
      idle: '待机',
      coding: '编码中',
      listening: '聆听中',
      transcribing: '转写中',
      success: '已发送',
      error: '出错了',
    });

    function previewFrame(state, elapsedMs, visual) { return renderFrame(state, elapsedMs, visual); }
    // END preview engine

    function makeClientId() {
      try {
        if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') return globalThis.crypto.randomUUID();
      } catch { /* fall through */ }
      return `yogo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    }

    const ONBOARD_KEY = 'atk-yogo-75-pro.onboarded.v1';
    function wasOnboarded() {
      try { return window.localStorage.getItem(ONBOARD_KEY) === '1'; } catch { return false; }
    }
    function markOnboarded() {
      try { window.localStorage.setItem(ONBOARD_KEY, '1'); } catch { /* private mode */ }
    }

    function keyMatches(event, keyName) {
      if (!keyName) return false;
      const wanted = String(keyName).toLowerCase();
      return String(event.key || '').toLowerCase() === wanted || String(event.code || '').toLowerCase() === wanted;
    }

    function getBattery(host) {
      const battery = host && host.battery;
      if (!battery || battery.available !== true) return null;
      const percent = Number(battery.percent);
      if (!Number.isFinite(percent)) return null;
      return {
        percent: Math.max(0, Math.min(100, Math.round(percent))),
        charging: Boolean(battery.charging),
      };
    }

    function batteryColor(battery) {
      if (!battery) return 'var(--dsw-alias-label-secondary, GrayText)';
      if (battery.charging) return 'var(--dsw-alias-state-success-primary, #1a9d68)';
      if (battery.percent <= 10) return 'var(--dsw-alias-state-error-primary, #d24a43)';
      if (battery.percent <= 20) return 'var(--dsw-alias-state-warn-primary, #c48824)';
      return 'var(--dsw-alias-label-secondary, GrayText)';
    }

    function batteryGlyph(percent) {
      const level = Math.max(0, Math.min(100, Number(percent) || 0));
      return h('svg', {
        width: 20, height: 12, viewBox: '0 0 20 12', 'aria-hidden': true,
        style: { display: 'block', flex: '0 0 auto' },
      },
        h('rect', { x: 1, y: 1, width: 16, height: 10, rx: 2.5, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3 }),
        level > 0 ? h('rect', { x: 2.7, y: 2.7, width: 12.6 * level / 100, height: 6.6, rx: 1.2, fill: 'currentColor' }) : null,
        h('rect', { x: 18, y: 3.8, width: 1.5, height: 4.4, rx: 0.7, fill: 'currentColor' }));
    }

    function buttonStyle(extra) {
      return Object.assign({
        appearance: 'none',
        border: '1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.26))',
        borderRadius: 999,
        background: 'transparent',
        color: 'var(--dsw-alias-label-primary, CanvasText)',
        font: 'inherit',
        fontSize: 11,
        lineHeight: 1.3,
        padding: '3px 9px',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      }, extra || {});
    }

    // Composer slots can be remounted when switching Sessions. Keep the last
    // host snapshot at plugin scope so a remount does not briefly show the
    // initial "Connecting…" state.
    let lastHostSnapshot = null;

    function createPanel(ctx, getSpeech) {
      return function YogoPanel(props) {
        const t = props.t;
        const propsRef = useRef(props);
        propsRef.current = props;
        const tRef = useRef(t);
        tRef.current = t;
        const tr = key => tRef.current(key);

        const [host, setHost] = useState(() => lastHostSnapshot);
        const [hostDown, setHostDown] = useState(false);
        const hostRef = useRef(null);
        hostRef.current = host;
        const [ui, setUi] = useState(() => ({
          phase: 'idle',
          message: '',
          pendingText: '',
          details: !wasOnboarded(),
          tone: 'info',
        }));
        const uiRef = useRef(ui);
        uiRef.current = ui;
        const [, setTick] = useState(0);
        const activeRef = useRef(null);
        const heldRef = useRef(null);
        const pendingRef = useRef('');
        const feedbackTimerRef = useRef();
        const mountedRef = useRef(true);
        const clientIdRef = useRef(null);
        if (!clientIdRef.current) clientIdRef.current = makeClientId();
        const sequenceRef = useRef(0);
        const changedAtRef = useRef(Date.now());
        const lastDisplayRef = useRef('');
        const actionsRef = useRef({});

        const clearFeedbackTimer = () => {
          if (feedbackTimerRef.current) {
            clearTimeout(feedbackTimerRef.current);
            feedbackTimerRef.current = undefined;
          }
        };

        const scheduleClearNotice = delay => {
          clearFeedbackTimer();
          feedbackTimerRef.current = setTimeout(() => {
            if (!mountedRef.current) return;
            setUi(current => current.phase === 'notice' ? { ...current, phase: 'idle', message: '', tone: 'info' } : current);
          }, delay);
        };

        const notify = (tone, message, autoClearMs) => {
          clearFeedbackTimer();
          setUi(current => ({ ...current, phase: 'notice', tone, message, pendingText: '' }));
          if (autoClearMs) scheduleClearNotice(autoClearMs);
        };

        const errorText = error => {
          let code = 'generic';
          let detail = '';
          if (error instanceof VoiceError) {
            code = error.code.startsWith('err.') ? error.code.slice(4) : error.code;
            detail = error.detail || '';
          } else if (error instanceof CaptureError) {
            code = error.kind === 'permission' ? 'micDenied'
              : error.kind === 'deviceMissing' ? 'micMissing'
                : error.kind === 'cancelled' ? 'micCancelled'
                  : `mic${error.kind[0].toUpperCase()}${error.kind.slice(1)}`;
          } else {
            detail = error && error.message ? String(error.message) : String(error || '');
          }
          const text = tr(`err.${code}`);
          if ((code === 'transcription' || code === 'generic' || code === 'catalog' || code === 'failed') && detail) return text + detail;
          return text;
        };

        const postJson = async (path, body) => {
          try {
            const response = await fetch(`${API}/${path}`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(body),
              cache: 'no-store',
              keepalive: true,
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            if (data && data.state) {
              lastHostSnapshot = data.state;
              hostRef.current = data.state;
              if (mountedRef.current) {
                setHost(data.state);
                setHostDown(false);
              }
            }
            return data;
          } catch {
            if (mountedRef.current) setHostDown(true);
            return undefined;
          }
        };

        const announcePtt = (action, source) => postJson('ptt', {
          action, source, clientId: clientIdRef.current,
        });

        const reportOutcome = (outcome, message) => postJson('client-state', {
          outcome, message: message || '', clientId: clientIdRef.current,
        });

        const autoSendEnabled = () => !(hostRef.current && hostRef.current.config && hostRef.current.config.sendOnRelease === false);
        const voiceEnabled = () => !(hostRef.current && hostRef.current.config && hostRef.current.config.voiceEnabled === false);

        const releaseActive = active => {
          if (active.timer) {
            clearTimeout(active.timer);
            active.timer = undefined;
          }
          if (activeRef.current === active) activeRef.current = null;
          if (heldRef.current === active.source) heldRef.current = null;
        };

        const finishVoice = active => {
          if (!active || active.cancelled || active.finishing) return;
          if (!active.upSent) {
            active.upSent = true;
            void announcePtt('up', active.source);
          }
          if (!active.ready) {
            active.stopRequested = true;
            return;
          }
          active.finishing = true;
          if (active.timer) {
            clearTimeout(active.timer);
            active.timer = undefined;
          }
          setUi(current => ({ ...current, phase: 'transcribing', message: '' }));
          void (async () => {
            try {
              const audio = await active.rec.stop(active.catalog.maxDurationSeconds);
              if (active.cancelled || activeRef.current !== active) return;
              if (!audio || audio.byteLength === 0) throw new VoiceError('err.micEmpty');
              if (Number.isFinite(active.catalog.maxAudioBytes) && audio.byteLength > active.catalog.maxAudioBytes) {
                throw new VoiceError('err.tooLarge');
              }
              const result = await active.speech.transcribe({
                audioBase64: audioBase64(audio),
                providerId: active.catalog.selection.providerId,
                language: active.catalog.selection.language,
              }, active.abort.signal);
              if (active.cancelled || activeRef.current !== active) return;
              if (!result || !result.ok) {
                const detail = result && result.error && result.error.message ? String(result.error.message) : '';
                throw new VoiceError('err.transcription', detail);
              }
              const text = String(result.value && result.value.text || '').trim();
              if (!text) {
                releaseActive(active);
                notify('info', tr('err.empty'), 3500);
                void reportOutcome('empty', '没有识别到语音');
                return;
              }
              const actions = propsRef.current.inputActions;
              const shouldAutoSend = autoSendEnabled();
              const inserted = actions.insertText(text, active.span);
              if (inserted && shouldAutoSend) actions.submit();
              releaseActive(active);
              if (inserted) {
                const firstSuccess = !wasOnboarded();
                markOnboarded();
                if (firstSuccess) setUi(current => ({ ...current, details: false }));
                notify('success', tr(shouldAutoSend ? 'success.sent' : 'success.inserted'), 4200);
                void reportOutcome('success', shouldAutoSend ? '已发送当前草稿' : '已插入草稿');
              } else {
                pendingRef.current = text;
                clearFeedbackTimer();
                setUi(current => ({ ...current, phase: 'conflict', message: tr('conflict'), pendingText: text, tone: 'error' }));
                void reportOutcome('pending', '转写已完成，等待手动插入');
              }
            } catch (error) {
              if (active.cancelled) return;
              failActive(active, error);
            }
          })();
        };

        const failActive = (active, error) => {
          if (active && active.cancelled) return;
          if (active && activeRef.current !== active) return;
          if (active) {
            active.cancelled = true;
            try { active.abort.abort(); } catch { /* already aborted */ }
            releaseActive(active);
            if (active.rec) void active.rec.dispose().catch(() => {});
          }
          const message = errorText(error);
          if (mountedRef.current) {
            clearFeedbackTimer();
            setUi(current => ({ ...current, phase: 'notice', tone: 'error', message, pendingText: '' }));
          }
          void reportOutcome('error', message);
        };

        const startCapture = async active => {
          try {
            const speech = getSpeech();
            if (!speech) throw new VoiceError('err.noSpeech');
            active.speech = speech;
            const catalogResult = await speech.catalog();
            if (active.cancelled) return;
            if (!catalogResult || !catalogResult.ok) {
              const detail = catalogResult && catalogResult.error && catalogResult.error.message
                ? String(catalogResult.error.message) : '';
              throw new VoiceError('err.catalog', detail);
            }
            const catalog = catalogResult.value;
            const provider = catalog && Array.isArray(catalog.providers)
              ? catalog.providers.find(item => item.id === catalog.selection.providerId) : undefined;
            const problem = readinessProblem(provider);
            if (problem) throw new VoiceError(`err.${problem.code}`, problem.detail);
            active.catalog = catalog;
            const rec = new VoiceRecording();
            active.rec = rec;
            await rec.start(error => {
              if (activeRef.current === active && !active.cancelled && !active.finishing) failActive(active, error);
            });
            if (active.cancelled || activeRef.current !== active) {
              await rec.dispose().catch(() => {});
              return;
            }
            active.ready = true;
            if (mountedRef.current) setUi(current => ({ ...current, phase: 'recording', message: '' }));
            const maxSeconds = Math.max(1, Number(catalog.maxDurationSeconds) || 120);
            active.timer = setTimeout(() => {
              if (activeRef.current === active) finishVoice(active);
            }, Math.max(800, maxSeconds * 1000 - 120));
            if (active.blurredAt && !document.hasFocus()) {
              // The permission prompt also blurs the page; after this short grace,
              // a page that is still unfocused will never receive the keyup.
              window.setTimeout(() => {
                if (activeRef.current !== active || active.cancelled || active.finishing) return;
                if (!document.hasFocus()) {
                  heldRef.current = null;
                  finishVoice(active);
                }
              }, 180);
            }
            if (active.stopRequested) finishVoice(active);
          } catch (error) {
            if (!active.cancelled) failActive(active, error);
          }
        };

        const beginVoice = source => {
          if (!voiceEnabled()) return false;
          if (activeRef.current) return false;
          const state = uiRef.current.phase;
          if (state === 'requesting' || state === 'recording' || state === 'transcribing') return false;
          clearFeedbackTimer();
          pendingRef.current = '';
          const actions = propsRef.current.inputActions;
          let span;
          try {
            span = actions.captureInsertion();
          } catch {
            span = { revision: -1, start: 0, end: 0 };
          }
          const active = {
            id: ++sequenceRef.current,
            source,
            span,
            rec: undefined,
            speech: undefined,
            catalog: undefined,
            abort: new AbortController(),
            cancelled: false,
            ready: false,
            finishing: false,
            stopRequested: false,
            upSent: false,
            blurredAt: undefined,
            timer: undefined,
          };
          activeRef.current = active;
          heldRef.current = source;
          setUi(current => ({ ...current, phase: 'requesting', message: '', pendingText: '', tone: 'info' }));
          void announcePtt('down', source).then(result => {
            if (result && result.accepted === false && activeRef.current === active) {
              failActive(active, new VoiceError('err.busy'));
            }
          });
          void startCapture(active);
          return true;
        };

        const endVoice = source => {
          if (heldRef.current === source) heldRef.current = null;
          const active = activeRef.current;
          if (active && active.source === source) finishVoice(active);
        };

        const cancelVoice = (reason, quiet) => {
          const active = activeRef.current;
          heldRef.current = null;
          clearFeedbackTimer();
          if (!active) {
            if (!quiet && mountedRef.current && uiRef.current.phase === 'notice') {
              setUi(current => ({ ...current, phase: 'idle', message: '', pendingText: '' }));
            }
            return;
          }
          active.cancelled = true;
          try { active.abort.abort(); } catch { /* already aborted */ }
          releaseActive(active);
          if (active.rec) void active.rec.dispose().catch(() => {});
          if (!quiet && mountedRef.current) {
            setUi(current => ({ ...current, phase: 'idle', message: '', pendingText: '', tone: 'info' }));
          }
          void reportOutcome('cancelled', reason ? `cancelled:${reason}` : 'cancelled');
        };

        const clearPending = () => {
          pendingRef.current = '';
          if (mountedRef.current) {
            setUi(current => ({ ...current, pendingText: '', phase: current.phase === 'conflict' ? 'idle' : current.phase, message: current.phase === 'conflict' ? '' : current.message }));
          }
        };

        const insertPending = () => {
          const text = pendingRef.current;
          if (!text) return;
          let ok = false;
          try {
            const actions = propsRef.current.inputActions;
            ok = actions.insertText(text, actions.captureInsertion());
          } catch { ok = false; }
          if (ok) {
            pendingRef.current = '';
            const firstSuccess = !wasOnboarded();
            markOnboarded();
            if (firstSuccess) setUi(current => ({ ...current, details: false }));
            const shouldAutoSend = autoSendEnabled();
            if (shouldAutoSend) propsRef.current.inputActions.submit();
            notify('success', tr(shouldAutoSend ? 'success.sent' : 'success.inserted'), 4200);
            void reportOutcome('success', shouldAutoSend ? '已发送当前草稿' : '已插入草稿');
          } else {
            setUi(current => ({ ...current, message: tr('conflictRetry'), tone: 'error' }));
          }
        };

        const discardPending = () => {
          pendingRef.current = '';
          setUi(current => ({ ...current, phase: 'idle', message: '', pendingText: '', tone: 'info' }));
          void reportOutcome('cancelled', '转写草稿已丢弃');
        };

        const handleKeyDown = event => {
          if (event.repeat) return;
          if (!voiceEnabled()) return;
          const triggers = hostRef.current && hostRef.current.triggers ? hostRef.current.triggers : {};
          const pttKey = triggers.pushToTalk || DEFAULT_PTT;
          const cancelKey = triggers.cancel === undefined ? DEFAULT_CANCEL : triggers.cancel;
          if (keyMatches(event, pttKey)) {
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            event.preventDefault();
            event.stopPropagation();
            if (heldRef.current === null && !activeRef.current) {
              beginVoice('keyboard');
            }
            return;
          }
          if (keyMatches(event, cancelKey)) {
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            event.preventDefault();
            event.stopPropagation();
            cancelVoice('cancel-key');
            return;
          }
          if (event.key === 'Escape' && activeRef.current) {
            event.preventDefault();
            cancelVoice('escape');
          }
        };

        const handleKeyUp = event => {
          if (!voiceEnabled()) return;
          const triggers = hostRef.current && hostRef.current.triggers ? hostRef.current.triggers : {};
          const pttKey = triggers.pushToTalk || DEFAULT_PTT;
          if (keyMatches(event, pttKey)) {
            event.preventDefault();
            event.stopPropagation();
            if (heldRef.current === 'keyboard') endVoice('keyboard');
          }
        };

        const handleBlur = () => {
          const active = activeRef.current;
          if (!active || active.cancelled || active.finishing) return;
          active.blurredAt = Date.now();
          if (active.ready) {
            heldRef.current = null;
            finishVoice(active);
          }
        };

        const handleVisibility = () => {
          if (document.visibilityState === 'hidden' && activeRef.current) cancelVoice('hidden');
        };

        actionsRef.current = {
          beginVoice,
          endVoice,
          finishVoice,
          cancelVoice,
          clearPending,
          handleKeyDown,
          handleKeyUp,
          handleBlur,
          handleVisibility,
        };

        useEffect(() => {
          mountedRef.current = true;
          let stopped = false;
          let timer;
          const poll = async () => {
            if (stopped || document.visibilityState === 'hidden') return;
            try {
              const response = await fetch(`${API}/state`, { cache: 'no-store' });
              if (!response.ok) throw new Error(`HTTP ${response.status}`);
              const value = await response.json();
              if (!stopped && value && value.ok) {
                lastHostSnapshot = value;
                setHost(value);
                setHostDown(false);
              }
            } catch {
              if (!stopped) setHostDown(true);
            }
          };
          const pollLoop = async () => {
            await poll();
            if (!stopped) timer = setTimeout(pollLoop, document.visibilityState === 'hidden' ? 3000 : 900);
          };
          void pollLoop();
          window.addEventListener('keydown', handleKeyDown, true);
          window.addEventListener('keyup', handleKeyUp, true);
          window.addEventListener('blur', handleBlur);
          document.addEventListener('visibilitychange', handleVisibility);
          return () => {
            stopped = true;
            mountedRef.current = false;
            if (timer) clearTimeout(timer);
            window.removeEventListener('keydown', handleKeyDown, true);
            window.removeEventListener('keyup', handleKeyUp, true);
            window.removeEventListener('blur', handleBlur);
            document.removeEventListener('visibilitychange', handleVisibility);
            actionsRef.current.cancelVoice('unmount', true);
            clearFeedbackTimer();
          };
          // The handlers in actionsRef read the latest props/refs; listeners stay stable.
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, []);

        useEffect(() => {
          return () => {
            actionsRef.current.cancelVoice('session', true);
            actionsRef.current.clearPending();
            if (mountedRef.current) {
              clearFeedbackTimer();
              setUi(current => ({ ...current, phase: 'idle', message: '', pendingText: '', tone: 'info' }));
            }
          };
        }, [props.sessionId]);

        useEffect(() => {
          let raf;
          let last = 0;
          const loop = now => {
            if (now - last >= 62) {
              last = now;
              setTick(value => (value + 1) & 0xffff);
            }
            raf = requestAnimationFrame(loop);
          };
          raf = requestAnimationFrame(loop);
          return () => cancelAnimationFrame(raf);
        }, []);

        const localActive = ui.phase === 'requesting' || ui.phase === 'recording'
          ? (ui.phase === 'requesting' ? 'listening' : 'listening')
          : ui.phase === 'transcribing' ? 'transcribing' : null;
        const displayState = localActive || (host && host.desiredState) || 'idle';
        if (lastDisplayRef.current !== displayState) {
          lastDisplayRef.current = displayState;
          changedAtRef.current = Date.now();
        }
        const visualForState = state => host && host.config && host.config.states
          ? host.config.states[state] : undefined;
        const frame = previewFrame(displayState, Date.now() - changedAtRef.current, visualForState(displayState));
        const pttKey = (host && host.triggers && host.triggers.pushToTalk) || DEFAULT_PTT;
        const cancelKey = host && host.triggers && host.triggers.cancel !== undefined ? host.triggers.cancel : DEFAULT_CANCEL;
        const autoSend = !(host && host.config && host.config.sendOnRelease === false);
        const screenEnabled = !(host && host.screen && host.screen.disabled)
          && !(host && host.config && host.config.screenEnabled === false);
        const voiceAllowed = !(host && host.config && host.config.voiceEnabled === false);
        const connected = screenEnabled && Boolean(host && host.screen && host.screen.connected);
        const sleeping = connected && Boolean(host && host.screen && host.screen.sleeping);
        const screenError = host && host.screen && host.screen.error ? String(host.screen.error) : '';
        const battery = getBattery(host);
        const batteryTone = batteryColor(battery);
        const active = Boolean(activeRef.current) || localActive !== null;

        const dots = [];
        for (let i = 0; i < 36; i++) {
          dots.push(h('span', {
            key: i,
            style: {
              display: 'block',
              width: 3.5,
              height: 3.5,
              borderRadius: 1,
              backgroundColor: `rgb(${frame[i * 3]},${frame[i * 3 + 1]},${frame[i * 3 + 2]})`,
              boxShadow: `0 0 3px rgba(${frame[i * 3]},${frame[i * 3 + 1]},${frame[i * 3 + 2]},0.32)`,
            },
          }));
        }

        const statusText = hostDown && !host ? tr('host.unreachable')
          : !host ? tr('hardware.loading')
            : !screenEnabled ? tr('hardware.disabled')
              : connected ? tr(sleeping ? 'hardware.sleeping' : 'hardware.connected') : tr('hardware.disconnected');

        const indicatorColor = hostDown ? 'var(--dsw-alias-state-error-primary, #d24a43)'
          : !screenEnabled && host ? 'var(--dsw-alias-label-dimmed, #8a8f98)'
            : connected ? 'var(--dsw-alias-state-success-primary, #1a9d68)'
              : 'var(--dsw-alias-state-warn-primary, #c48824)';

        const trialDown = event => {
          if (event.button !== undefined && event.button !== 0) return;
          event.preventDefault();
          try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* not critical */ }
          beginVoice('ui');
        };
        const trialUp = () => {
          if (heldRef.current === 'ui') endVoice('ui');
        };

        const recordingNow = ui.phase === 'recording';
        const requestingNow = ui.phase === 'requesting';
        const transcribingNow = ui.phase === 'transcribing';

        const actionRow = h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' } },
          active
            ? h(React.Fragment, null,
              h('span', {
                role: 'status',
                'aria-live': 'polite',
                style: { fontSize: 11, color: 'var(--dsw-alias-label-primary, CanvasText)', display: 'inline-flex', alignItems: 'center', gap: 5 },
              },
                h('span', {
                  'aria-hidden': true,
                  style: { width: 6, height: 6, borderRadius: '50%', backgroundColor: 'var(--dsw-alias-state-error-primary, #d24a43)', display: 'inline-block' },
                }),
                requestingNow ? tr('requesting') : recordingNow ? tr(autoSend ? 'recording' : 'recording.insert') : transcribingNow ? tr('transcribing') : tr(autoSend ? 'recording' : 'recording.insert')),
              h('button', {
                type: 'button',
                onClick: () => cancelVoice('button'),
                style: buttonStyle(),
                'aria-label': tr('cancel'),
              }, tr('cancel')))
            : [
              h('span', {
                key: 'battery',
                role: 'img',
                title: battery
                  ? `${tr('battery.label')} ${battery.percent}%${battery.charging ? ' · ' + tr('battery.charging') : ''}`
                  : tr('battery.unavailable'),
                'aria-label': battery
                  ? `${tr('battery.label')} ${battery.percent}%${battery.charging ? ' ' + tr('battery.charging') : ''}`
                  : tr('battery.unavailable'),
                style: {
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                  fontSize: 11, whiteSpace: 'nowrap',
                  color: battery ? batteryTone : 'var(--dsw-alias-label-secondary, GrayText)',
                },
              },
                batteryGlyph(battery ? battery.percent : 0),
                battery
                  ? h(React.Fragment, null,
                    h('span', {}, `${battery.percent}%`),
                    battery.charging ? h('span', {}, tr('battery.charging')) : null)
                  : h('span', {}, tr('battery.unavailable'))),
              h('button', {
                key: 'trial',
                type: 'button',
                disabled: !voiceAllowed,
                onPointerDown: voiceAllowed ? trialDown : undefined,
                onPointerUp: voiceAllowed ? trialUp : undefined,
                onPointerCancel: voiceAllowed ? trialUp : undefined,
                onLostPointerCapture: voiceAllowed ? trialUp : undefined,
                onContextMenu: event => event.preventDefault(),
                style: buttonStyle(voiceAllowed ? undefined : { opacity: 0.5, cursor: 'default' }),
                title: tr('trial'),
              }, tr('trial')),
              h('button', {
                key: 'details',
                type: 'button',
                'aria-expanded': ui.details,
                onClick: () => setUi(current => {
                  const details = !current.details;
                  if (!details) markOnboarded();
                  return { ...current, details };
                }),
                style: buttonStyle({ color: 'var(--dsw-alias-label-secondary, GrayText)' }),
              }, ui.details ? tr('hideDetails') : tr('details')),
            ]);

        const bar = h('div', {
          style: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexWrap: 'wrap',
            gap: 10,
            padding: '4px 8px',
            color: 'var(--dsw-alias-label-secondary, GrayText)',
            fontSize: 11,
            lineHeight: 1.35,
          },
          'data-atk-yogo-state': displayState,
        },
          h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 } },
            h('div', {
              role: 'img',
              'aria-label': 'ATK YOGO 75 Pro dot-matrix preview',
              style: {
                boxSizing: 'content-box',
                width: 30, height: 30, padding: 3, flex: '0 0 auto',
                display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gridAutoRows: '1fr', gap: 0.8,
                justifyItems: 'center', alignItems: 'center',
                borderRadius: 6,
                background: 'linear-gradient(145deg, #0b0d16, #020308)',
                boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.08)',
              },
            }, dots),
            h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' } },
              h('span', { style: { fontWeight: 600, color: 'var(--dsw-alias-label-primary, CanvasText)', letterSpacing: '0.02em' } }, tr('brand')),
              h('span', { 'aria-hidden': true, style: { width: 5, height: 5, borderRadius: '50%', backgroundColor: indicatorColor, display: 'inline-block' } }),
              h('span', { role: 'status', 'aria-live': 'polite', title: statusText, style: { color: 'var(--dsw-alias-label-secondary, GrayText)' } },
                displayState === 'success' && autoSend ? tr('state.sent') : tr(`state.${displayState}`)),
              !connected || hostDown
                ? h('span', {
                  style: {
                    color: hostDown ? 'var(--dsw-alias-state-error-primary, #d24a43)'
                      : !screenEnabled ? 'var(--dsw-alias-label-secondary, GrayText)'
                        : 'var(--dsw-alias-state-warn-primary, #c48824)',
                    overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 170,
                  },
                  title: statusText,
                }, `· ${statusText}`)
                : null,
            ),
          ),
          actionRow,
        );

        const noticeRow = ui.phase === 'conflict'
          ? h('div', { role: 'alert', style: { display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 6, padding: '0 8px 4px', fontSize: 11, color: 'var(--dsw-alias-state-error-primary, #d24a43)' } },
            h('span', {}, ui.message),
            h('button', { type: 'button', onClick: insertPending, style: buttonStyle() }, tr(autoSend ? 'insertSend' : 'insert')),
            h('button', { type: 'button', onClick: discardPending, style: buttonStyle() }, tr('discard')),
          )
          : ui.phase === 'notice' && ui.message
            ? h('div', {
              role: ui.tone === 'error' ? 'alert' : 'status',
              'aria-live': 'polite',
              style: {
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 6, padding: '0 8px 4px', fontSize: 11,
                color: ui.tone === 'error' ? 'var(--dsw-alias-state-error-primary, #d24a43)'
                  : ui.tone === 'success' ? 'var(--dsw-alias-state-success-primary, #1a9d68)' : 'var(--dsw-alias-label-secondary, GrayText)',
                textAlign: 'center',
              },
            },
              h('span', {}, ui.message),
              h('button', {
                type: 'button',
                onClick: () => { clearFeedbackTimer(); setUi(current => ({ ...current, phase: 'idle', message: '', tone: 'info' })); },
                style: buttonStyle({ padding: '1px 7px', fontSize: 10 }),
              }, tr('dismiss')),
            )
            : null;

        const paragraph = { margin: '0 0 5px', fontSize: 12, lineHeight: 1.6, color: 'var(--dsw-alias-label-secondary, GrayText)' };
        const detail1 = tr('details.1').replace(/F8/g, pttKey);
        const detail2 = tr('details.2').replace(/F9/g, cancelKey || '—');
        const detailRows = [];
        if (ui.details) {
          detailRows.push(h('div', {
            key: 'details',
            style: {
              margin: '2px auto 4px', padding: '10px 12px', maxWidth: 720, boxSizing: 'border-box',
              border: '1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.22))',
              borderRadius: 10, backgroundColor: 'var(--dsw-alias-bg-layer-1, rgba(127,127,127,0.06))',
              color: 'var(--dsw-alias-label-secondary, GrayText)',
            },
          },
            h('div', { style: { ...paragraph, fontWeight: 600, color: 'var(--dsw-alias-label-primary, CanvasText)' } }, tr('details.title')),
            h('div', { style: paragraph }, detail1),
            h('div', { style: paragraph }, detail2),
            h('div', { style: paragraph }, tr(autoSend ? 'details.3' : 'details.3.insertOnly')),
            h('div', { style: paragraph }, tr('details.4')),
            h('div', { style: paragraph }, tr('details.5')),
            h('div', { style: paragraph }, tr('details.6')),
            h('div', { style: { ...paragraph, margin: '8px 0 2px', color: 'var(--dsw-alias-label-primary, CanvasText)' } },
              h('span', { style: { fontWeight: 600 } }, tr('details.hardware')),
              !screenEnabled && host ? tr('hardware.disabled') : connected ? tr(sleeping ? 'hardware.sleeping' : 'hardware.connected') : hostDown ? tr('host.unreachable') : tr('hardware.disconnected'),
              screenError ? ` · ${tr('details.screenError')}${screenError}` : ''),
            h('div', { style: { ...paragraph, margin: '0 0 2px' } },
              h('span', { style: { fontWeight: 600, color: 'var(--dsw-alias-label-primary, CanvasText)' } }, tr('details.battery')),
              battery ? `${battery.percent}%${battery.charging ? ' · ' + tr('battery.charging') : ''}` : tr('battery.unavailable')),
            h('div', { style: { ...paragraph, margin: '0 0 2px' } },
              h('span', { style: { fontWeight: 600, color: 'var(--dsw-alias-label-primary, CanvasText)' } }, tr('details.trigger')),
              `${pttKey} / ${cancelKey || '—'} · `, tr('details.fps'), `${host && host.screen ? host.screen.frameRate : 12} fps`),
            h('div', { style: { ...paragraph, margin: 0 } }, tr('details.voice')),
          ));
        }

        return h('div', { style: { width: '100%', boxSizing: 'border-box' } },
          bar,
          noticeRow,
          ...detailRows,
        );
      };
    }

    function cloneJson(value) {
      return JSON.parse(JSON.stringify(value));
    }

    function settingsFingerprint(value) {
      if (!value) return '';
      const states = {};
      for (const state of DISPLAY_STATES) {
        const entry = value.states && value.states[state] ? value.states[state] : {};
        states[state] = { animation: entry.animation, color: entry.color };
      }
      return JSON.stringify({
        screenEnabled: Boolean(value.screenEnabled),
        voiceEnabled: Boolean(value.voiceEnabled),
        sendOnRelease: Boolean(value.sendOnRelease),
        frameRate: value.frameRate,
        states,
      });
    }

    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

    const settingsCss = `
    .yogo-settings {
      --ys-line: var(--dsw-alias-border-l2, rgba(127,127,127,.22));
      --ys-muted: var(--dsw-alias-label-secondary, GrayText);
      --ys-subtle: var(--dsw-alias-label-tertiary, GrayText);
      --ys-card: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08)));
      --ys-stroke: var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l4, rgba(127,127,127,.2)));
      --ys-accent: var(--dsw-alias-state-business-primary, #3b6cf6);
      --ys-error: var(--dsw-alias-state-error-primary, #d24a43);
      --ys-success: var(--dsw-alias-state-success-primary, #1a9d68);
      display: grid;
      gap: 18px;
      max-width: 800px;
      padding: 24px 0 56px;
      color: var(--dsw-alias-label-primary, CanvasText);
      font-size: 14px;
      line-height: 22px;
    }
    .yogo-settings * { box-sizing: border-box; }
    .yogo-settings .ys-head h2 { margin: 0; font-size: 22px; line-height: 30px; font-weight: 600; letter-spacing: -.01em; }
    .yogo-settings .ys-head p { margin: 6px 0 0; font-size: 13px; line-height: 20px; color: var(--ys-muted); }
    .yogo-settings .ys-connection { display: flex; align-items: center; gap: 8px; min-height: 18px; font-size: 12px; line-height: 18px; color: var(--ys-muted); }
    .yogo-settings .ys-dot { display: inline-block; flex: 0 0 auto; width: 7px; height: 7px; border-radius: 50%; background: var(--ys-muted); }
    .yogo-settings .ys-section-title { margin: 8px 0 -9px 4px; font-size: 12px; line-height: 18px; font-weight: 600; color: var(--ys-subtle); letter-spacing: .02em; }
    .yogo-settings .ys-card { padding: 4px 16px; border: .5px solid var(--ys-stroke); border-radius: 20px; background: var(--ys-card); }
    .yogo-settings .ys-card > * + * { border-top: .5px solid var(--ys-line); }
    .yogo-settings .ys-row { display: flex; align-items: center; justify-content: space-between; gap: 24px; min-height: 48px; padding: 12px 0; }
    .yogo-settings .ys-text { display: grid; gap: 3px; min-width: 0; }
    .yogo-settings .ys-label { font-size: 14px; line-height: 22px; font-weight: 500; }
    .yogo-settings .ys-desc { margin: 0; font-size: 12px; line-height: 18px; color: var(--ys-muted); }
    .yogo-settings .ys-switch { position: relative; flex: 0 0 auto; width: 38px; height: 22px; padding: 0; border: 0; border-radius: 999px; background: var(--dsw-alias-border-l3, rgba(127,127,127,.42)); cursor: pointer; transition: background .16s ease; }
    .yogo-settings .ys-switch .ys-knob { position: absolute; left: 2px; top: 2px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: transform .16s ease; }
    .yogo-settings .ys-switch.ys-on { background: var(--ys-accent); }
    .yogo-settings .ys-switch.ys-on .ys-knob { transform: translateX(16px); }
    .yogo-settings .ys-switch:focus-visible, .yogo-settings .ys-button:focus-visible, .yogo-settings select:focus-visible, .yogo-settings input:focus-visible { outline: 2px solid var(--ys-accent); outline-offset: 2px; }
    .yogo-settings .ys-state-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; }
    .yogo-settings .ys-state-card { display: grid; gap: 12px; align-content: start; padding: 14px 16px; border: .5px solid var(--ys-stroke); border-radius: 20px; background: var(--ys-card); }
    .yogo-settings .ys-state-head { display: flex; align-items: center; gap: 14px; min-width: 0; }
    .yogo-settings .ys-preview { flex: 0 0 auto; width: 58px; height: 58px; padding: 5px; display: grid; grid-template-columns: repeat(6, 1fr); grid-auto-rows: 1fr; gap: 1.6px; border-radius: 11px; background: linear-gradient(145deg, #0b0d16, #020308); box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); }
    .yogo-settings .ys-matrix-dot { width: 100%; height: 100%; border-radius: 1.5px; }
    .yogo-settings .ys-state-title { display: grid; gap: 2px; min-width: 0; }
    .yogo-settings .ys-state-title strong { font-size: 14px; line-height: 20px; font-weight: 600; }
    .yogo-settings .ys-controls { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; align-items: end; }
    .yogo-settings .ys-field { display: grid; gap: 5px; min-width: 0; }
    .yogo-settings .ys-field > label { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--ys-subtle); }
    .yogo-settings .ys-field select, .yogo-settings .ys-hex { height: 34px; min-width: 0; padding: 0 10px; border: 1px solid var(--ys-line); border-radius: 10px; color: inherit; background: var(--dsw-alias-bg-layer-1, rgba(127,127,127,.06)); font: inherit; font-size: 13px; }
    .yogo-settings .ys-field select { width: 100%; cursor: pointer; }
    .yogo-settings .ys-color-controls { display: flex; align-items: center; gap: 8px; }
    .yogo-settings .ys-color-controls input[type="color"] { flex: 0 0 auto; width: 42px; height: 34px; padding: 3px; border: 1px solid var(--ys-line); border-radius: 10px; background: transparent; cursor: pointer; }
    .yogo-settings .ys-hex { flex: 1 1 auto; width: 100%; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; letter-spacing: .02em; }
    .yogo-settings .ys-notes { display: grid; gap: 3px; }
    .yogo-settings .ys-notes p { margin: 0; font-size: 12px; line-height: 18px; color: var(--ys-muted); }
    .yogo-settings .ys-status { margin: 0; font-size: 12px; line-height: 18px; color: var(--ys-muted); }
    .yogo-settings .ys-status.ys-error { color: var(--ys-error); }
    .yogo-settings .ys-status.ys-saved { color: var(--ys-success); }
    .yogo-settings .ys-actions { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
    .yogo-settings .ys-button { appearance: none; border: 1px solid var(--ys-line); border-radius: 999px; background: transparent; color: inherit; padding: 7px 15px; font: inherit; font-size: 13px; line-height: 20px; cursor: pointer; }
    .yogo-settings .ys-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.12)); }
    .yogo-settings .ys-button.ys-primary { background: var(--ys-accent); border-color: transparent; color: #fff; font-weight: 500; }
    .yogo-settings .ys-button:disabled { opacity: .45; cursor: default; }
    .yogo-settings .ys-banner { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border: 1px solid var(--ys-line); border-radius: 14px; background: var(--ys-card); font-size: 13px; line-height: 20px; }
    .yogo-settings .ys-banner.ys-error { color: var(--ys-error); }
    .yogo-settings .ys-loading { margin: 0; color: var(--ys-muted); }
    @media (max-width: 760px) {
      .yogo-settings { padding-top: 16px; padding-bottom: 36px; }
      .yogo-settings .ys-row { gap: 16px; }
      .yogo-settings .ys-state-grid { grid-template-columns: 1fr; }
      .yogo-settings .ys-actions { justify-content: stretch; }
      .yogo-settings .ys-actions .ys-button { flex: 1 1 auto; }
    }
    `;

    function createSettingsPanel() {
      return function YogoSettings(props) {
        const tRef = useRef(props.t);
        tRef.current = props.t;
        const tr = key => tRef.current(key);
        const mountedRef = useRef(true);
        const animationStartRef = useRef(Date.now());
        const [saved, setSaved] = useState(null);
        const [draft, setDraft] = useState(null);
        const [defaults, setDefaults] = useState(null);
        const [editable, setEditable] = useState(false);
        const [loading, setLoading] = useState(true);
        const [problem, setProblem] = useState('');
        const [saveState, setSaveState] = useState('idle');
        const [saveMessage, setSaveMessage] = useState('');
        const [hexDrafts, setHexDrafts] = useState({});
        const [host, setHost] = useState(() => lastHostSnapshot);
        const [hostDown, setHostDown] = useState(false);
        const [, setTick] = useState(0);

        const loadSettings = async () => {
          try {
            const response = await fetch(`${API}/settings`, { cache: 'no-store' });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data.ok) throw new Error(data.error || `HTTP ${response.status}`);
            if (!mountedRef.current) return;
            setSaved(cloneJson(data.settings));
            setDraft(cloneJson(data.settings));
            setDefaults(cloneJson(data.defaults));
            setEditable(Boolean(data.editable));
            setLoading(false);
            setProblem(data.editable ? '' : tr('settings.unavailable'));
          } catch (error) {
            if (!mountedRef.current) return;
            setLoading(false);
            setProblem(`${tr('settings.loadError')}${error instanceof Error ? error.message : String(error)}`);
          }
        };

        useEffect(() => {
          mountedRef.current = true;
          void loadSettings();
          return () => { mountedRef.current = false; };
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, []);

        useEffect(() => {
          let raf;
          let last = 0;
          const loop = now => {
            if (now - last >= 62) {
              last = now;
              setTick(value => (value + 1) & 0xffff);
            }
            raf = requestAnimationFrame(loop);
          };
          raf = requestAnimationFrame(loop);
          return () => cancelAnimationFrame(raf);
        }, []);

        useEffect(() => {
          let stopped = false;
          let timer;
          const poll = async () => {
            if (stopped) return;
            if (document.visibilityState !== 'hidden') {
              try {
                const response = await fetch(`${API}/state`, { cache: 'no-store' });
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const value = await response.json();
                if (!stopped && value && value.ok) {
                  lastHostSnapshot = value;
                  setHost(value);
                  setHostDown(false);
                }
              } catch {
                if (!stopped) setHostDown(true);
              }
            }
            if (!stopped) timer = setTimeout(poll, 1500);
          };
          void poll();
          return () => { stopped = true; if (timer) clearTimeout(timer); };
        }, []);

        const clearMessages = () => {
          setSaveState('idle');
          setSaveMessage('');
        };

        const updateDraft = updater => {
          setDraft(current => {
            if (!current) return current;
            const next = cloneJson(current);
            updater(next);
            return next;
          });
          clearMessages();
        };

        const setAnimation = (state, animation) => {
          updateDraft(next => { next.states[state].animation = animation; });
        };

        const setColor = (state, color) => {
          const normalized = String(color).toLowerCase();
          if (!/^#[0-9a-f]{6}$/.test(normalized)) return;
          updateDraft(next => { next.states[state].color = normalized; });
          setHexDrafts(current => {
            if (!(state in current)) return current;
            const next = { ...current };
            delete next[state];
            return next;
          });
        };

        const changeHex = (state, text) => {
          setHexDrafts(current => ({ ...current, [state]: text }));
          const candidate = text.trim().startsWith('#') ? text.trim() : `#${text.trim()}`;
          if (/^#[0-9a-f]{6}$/i.test(candidate)) {
            setDraft(current => {
              if (!current) return current;
              const next = cloneJson(current);
              next.states[state].color = candidate.toLowerCase();
              return next;
            });
            clearMessages();
          }
        };

        const finishHex = state => {
          setHexDrafts(current => {
            if (!(state in current)) return current;
            const next = { ...current };
            delete next[state];
            return next;
          });
        };

        const retryLoad = () => {
          setLoading(true);
          setProblem('');
          void loadSettings();
        };

        const resetDefaults = () => {
          if (!defaults) return;
          setDraft(cloneJson(defaults));
          setHexDrafts({});
          clearMessages();
        };

        const save = async () => {
          if (!draft || !editable || saveState === 'saving') return;
          setSaveState('saving');
          setSaveMessage('');
          const body = JSON.stringify(draft);
          try {
            const response = await fetch(`${API}/settings`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body,
              cache: 'no-store',
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data.ok) throw new Error(data.error || `HTTP ${response.status}`);
            setSaved(cloneJson(data.settings || draft));
            setDraft(cloneJson(data.settings || draft));
            setSaveState('saved');
            setSaveMessage(tr('settings.saved'));
            setProblem('');
          } catch (error) {
            // Saving restarts this host plugin. If the response connection was
            // closed by that restart, read the persisted settings and accept
            // them when they match the submitted draft.
            let applied = false;
            for (let attempt = 0; attempt < 6; attempt++) {
              await sleep(250);
              try {
                const check = await fetch(`${API}/settings`, { cache: 'no-store' });
                const checkData = await check.json();
                if (check.ok && checkData.ok && settingsFingerprint(checkData.settings) === settingsFingerprint(draft)) {
                  setSaved(cloneJson(checkData.settings));
                  setDraft(cloneJson(checkData.settings));
                  setDefaults(cloneJson(checkData.defaults));
                  setEditable(Boolean(checkData.editable));
                  setSaveState('saved');
                  setSaveMessage(tr('settings.saved'));
                  setProblem('');
                  applied = true;
                  break;
                }
              } catch { /* host may still be reconciling */ }
            }
            if (!applied) {
              setSaveState('error');
              setSaveMessage(`${tr('settings.saveError')}${error instanceof Error ? error.message : String(error)}`);
            }
          }
        };

        const dirty = Boolean(saved && draft && settingsFingerprint(saved) !== settingsFingerprint(draft));

        if (!draft) {
          return h('div', { className: 'yogo-settings', 'data-atk-yogo-settings': 'true' },
            h('style', { children: settingsCss }),
            h('header', { className: 'ys-head' },
              h('h2', {}, tr('settings.title')),
              h('p', {}, tr('settings.description'))),
            problem
              ? h('div', { className: 'ys-banner ys-error', role: 'alert' },
                h('span', {}, problem),
                h('button', { type: 'button', className: 'ys-button', onClick: retryLoad }, tr('settings.retry')))
              : h('p', { className: 'ys-loading', role: 'status' }, tr('settings.loading')));
        }

        const hostConnected = Boolean(host && host.screen && host.screen.connected);
        const hostScreenOff = Boolean(host && ((host.screen && host.screen.disabled) || (host.config && host.config.screenEnabled === false)));
        const connectionText = hostDown && !host ? tr('host.unreachable')
          : !host ? tr('hardware.loading')
            : hostScreenOff ? tr('settings.screenDisabledStatus')
              : hostConnected ? tr(host.screen.sleeping ? 'settings.screenSleeping' : 'settings.screenConnected') : tr('settings.screenDisconnected');
        const connectionColor = hostDown && !host ? 'var(--ys-error)'
          : hostScreenOff ? 'var(--dsw-alias-label-dimmed, GrayText)'
            : hostConnected ? 'var(--ys-success)' : 'var(--dsw-alias-state-warn-primary, #c48824)';
        const battery = getBattery(host);
        const batteryTone = batteryColor(battery);

        const featureRows = [
          ['screenEnabled', 'settings.features.screen', 'settings.features.screenHint'],
          ['voiceEnabled', 'settings.features.voice', 'settings.features.voiceHint'],
          ['sendOnRelease', 'settings.features.autoSend', 'settings.features.autoSendHint'],
        ].map(([key, labelKey, hintKey]) => h('div', { className: 'ys-row', key },
          h('div', { className: 'ys-text' },
            h('span', { className: 'ys-label' }, tr(labelKey)),
            h('p', { className: 'ys-desc' }, tr(hintKey))),
          h('button', {
            type: 'button',
            role: 'switch',
            'aria-checked': Boolean(draft[key]),
            'aria-label': tr(labelKey),
            className: `ys-switch${draft[key] ? ' ys-on' : ''}`,
            onClick: () => updateDraft(next => { next[key] = !next[key]; }),
          }, h('span', { className: 'ys-knob', 'aria-hidden': true }))));

        const cards = DISPLAY_STATES.map(state => {
          const visual = draft.states[state] || STATE_VISUAL_DEFAULTS[state];
          const frame = previewFrame(state, Date.now() - animationStartRef.current, visual);
          const dots = Array.from({ length: 36 }, (_, i) => h('span', {
            key: i,
            className: 'ys-matrix-dot',
            style: {
              backgroundColor: `rgb(${frame[i * 3]},${frame[i * 3 + 1]},${frame[i * 3 + 2]})`,
              boxShadow: `0 0 3px rgba(${frame[i * 3]},${frame[i * 3 + 1]},${frame[i * 3 + 2]},.32)`,
            },
          }));
          const stateName = tr(`state.${state}`);
          const animationId = `yogo-${state}-animation`;
          const colorId = `yogo-${state}-color`;
          const hexValue = hexDrafts[state] !== undefined ? hexDrafts[state] : visual.color;
          return h('div', { className: 'ys-state-card', key: state, 'data-yogo-settings-state': state },
            h('div', { className: 'ys-state-head' },
              h('div', { className: 'ys-preview', role: 'img', 'aria-label': `${stateName} preview` }, dots),
              h('div', { className: 'ys-state-title' },
                h('strong', {}, stateName),
                h('p', { className: 'ys-desc' }, tr(`settings.state.${state}.hint`)))),
            h('div', { className: 'ys-controls' },
              h('div', { className: 'ys-field' },
                h('label', { htmlFor: animationId }, tr('settings.animation')),
                h('select', {
                  id: animationId,
                  'aria-label': `${stateName} ${tr('settings.animation')}`,
                  value: visual.animation,
                  onChange: event => setAnimation(state, event.target.value),
                }, STATE_ANIMATION_IDS[state].map(id => h('option', { key: id, value: id }, tr(`anim.${state}.${id}`))))),
              h('div', { className: 'ys-field' },
                h('label', { htmlFor: colorId }, tr('settings.color')),
                h('div', { className: 'ys-color-controls' },
                  h('input', {
                    id: colorId,
                    type: 'color',
                    value: visual.color,
                    'aria-label': `${stateName} ${tr('settings.color')}`,
                    onChange: event => setColor(state, event.target.value),
                  }),
                  h('input', {
                    type: 'text',
                    className: 'ys-hex',
                    value: hexValue,
                    maxLength: 7,
                    spellCheck: false,
                    autoComplete: 'off',
                    'aria-label': `${stateName} ${tr('settings.hex')}`,
                    onChange: event => changeHex(state, event.target.value),
                    onBlur: () => finishHex(state),
                    onKeyDown: event => {
                      if (event.key === 'Enter') event.currentTarget.blur();
                      if (event.key === 'Escape') finishHex(state);
                    },
                  })))));
        });

        const statusLine = saveState === 'error' ? saveMessage
          : saveState === 'saved' && !dirty ? tr('settings.saved')
            : dirty ? tr('settings.unsaved') : '';
        const statusClass = saveState === 'error' ? ' ys-error' : saveState === 'saved' && !dirty ? ' ys-saved' : '';

        return h('div', { className: 'yogo-settings', 'data-atk-yogo-settings': 'true' },
          h('style', { children: settingsCss }),
          h('header', { className: 'ys-head' },
            h('h2', {}, tr('settings.title')),
            h('p', {}, tr('settings.description'))),
          h('div', { className: 'ys-connection', role: 'status', 'aria-live': 'polite' },
            h('span', { className: 'ys-dot', 'aria-hidden': true, style: { background: connectionColor } }),
            h('span', {}, connectionText),
            battery
              ? h('span', {
                role: 'img',
                title: `${tr('battery.label')} ${battery.percent}%${battery.charging ? ' · ' + tr('battery.charging') : ''}`,
                'aria-label': `${tr('battery.label')} ${battery.percent}%${battery.charging ? ' ' + tr('battery.charging') : ''}`,
                style: { marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5, color: batteryTone, whiteSpace: 'nowrap' },
              },
                batteryGlyph(battery.percent),
                h('span', {}, `${battery.percent}%`),
                battery.charging ? h('span', {}, tr('battery.charging')) : null)
              : null),
          problem
            ? h('div', { className: 'ys-banner ys-error', role: 'alert' },
              h('span', {}, problem),
              h('button', { type: 'button', className: 'ys-button', onClick: retryLoad }, tr('settings.retry')))
            : null,
          h('div', { className: 'ys-section-title' }, tr('settings.features')),
          h('div', { className: 'ys-card' }, featureRows),
          h('div', { className: 'ys-section-title' }, tr('settings.states')),
          h('p', { className: 'ys-desc', style: { margin: '0 0 -6px 4px' } }, tr('settings.statesHint')),
          h('div', { className: 'ys-state-grid' }, cards),
          h('div', { className: 'ys-notes' },
            h('p', {}, tr('settings.footerNote')),
            h('p', {}, tr('settings.triggerNote')),
            statusLine
              ? h('p', {
                className: `ys-status${statusClass}`,
                role: saveState === 'error' ? 'alert' : 'status',
                'aria-live': 'polite',
              }, statusLine)
              : null),
          h('div', { className: 'ys-actions' },
            h('button', {
              type: 'button',
              className: 'ys-button',
              disabled: !defaults || saveState === 'saving',
              onClick: resetDefaults,
            }, tr('settings.reset')),
            h('button', {
              type: 'button',
              className: 'ys-button ys-primary',
              disabled: !dirty || saveState === 'saving' || !editable,
              onClick: () => { void save(); },
            }, saveState === 'saving' ? tr('settings.saving') : tr('settings.save'))));
      };
    }

    function SettingsIcon(props) {
      const size = Number(props && props.size) || 18;
      const dots = [];
      for (let y = 0; y < 6; y++) {
        for (let x = 0; x < 6; x++) {
          const lit = (x === 0 && y < 5) || (y === 4 && x < 5) || (x === 2 && y === 1) || (x === 3 && y === 2);
          dots.push(h('rect', {
            key: `${x}-${y}`,
            x: 2.6 + x * 3.35, y: 2.6 + y * 3.35,
            width: 2.25, height: 2.25, rx: 0.55,
            opacity: lit ? 1 : 0.3,
          }));
        }
      }
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24',
        fill: 'currentColor', 'aria-hidden': true,
      }, dots);
    }

    return {
      inject: ['slots', 'remote', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }));
        // `remote:speech` is the DSH 0.4 associated service key for the
        // nested, optional service contributed by the official Voice Input
        // plugin. Property access stays `scope.remote.speech`.
        const speechRef = { current: undefined };
        ctx.inject(['remote:speech'], scope => {
          const speech = scope.remote && scope.remote.speech
            ? scope.remote.speech
            : (typeof scope.get === 'function' ? scope.get('remote:speech') : undefined);
          speechRef.current = speech;
          scope.effect(() => () => {
            if (speechRef.current === speech) speechRef.current = undefined;
          });
        });
        const Panel = createPanel(ctx, () => speechRef.current);
        const Settings = createSettingsPanel();
        const translate = ctx.locale.bind(NS);
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'atk-yogo-75-pro',
          order: 2,
          locale: NS,
        }, Panel));
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'atk-yogo-75-pro',
          order: 58,
          label: () => translate('settings.navLabel'),
          locale: NS,
        }, Settings));
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: 'atk-yogo-75-pro',
          order: 58,
        }, SettingsIcon));
      },
    };
  },
});
