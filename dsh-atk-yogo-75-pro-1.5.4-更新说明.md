# dsh-atk-yogo-75-pro 1.5.4 省电与自动休眠修复

- 安装包：`dsh-atk-yogo-75-pro-1.5.4.tgz`
- 基线版本：1.5.3
- 适用环境：Windows x64，DSH `^0.4.0-rc.1`
- 更新日期：2026-12-31

## 一、问题与原因

**现象**：键盘连接到 DSH 插件后无法按固件的空闲计时自动休眠，耗电很快；即使没有会话、没有人在使用，点阵也一直亮着。

**原因**：

- `ScreenController` 的渲染循环无条件按配置帧率持续发送帧。默认 12 fps、每帧 5 个 CMD 59 包，相当于每秒约 60 次 HID 输出；`framesSent` 实测已超过 121 万。
- 循环每 3 秒用 CMD 48 读取一次电量，进一步产生周期性 HID 通信。
- 没有任何“用户空闲后熄灭/停止发送”的逻辑。键盘固件的自动休眠计时以无 HID 流量为前提，持续写入会不断刷新它；点阵一直刷新本身也是显著耗电项。
- 硬件验证中还发现：退出恢复只尝试一次读回校验，2.4G 接收器偶发读回不一致时会把键盘留在自定义帧模式。

## 二、改动位置与代码

### 1. `lib/screen-controller.js`（主要省电策略）

新增常量与选项：

```js
export const BATTERY_POLL_MS = 60_000;
export const IDLE_BLANK_MS = 180_000;
export const STATIC_FRAME_HOLD_MS = 60_000;
export const SLEEP_POLL_MS = 500;
```

- **空闲熄屏停推**：注入空闲探针 `idleProbe`，无键鼠输入达到 `idleBlankMs`（默认 180 秒）时，先发送一帧全黑点阵，然后把 `sleeping` 置为 `true`；休眠期间不再渲染、不发送帧、不轮询电量，只以 `sleepPollMs` 低频检查空闲状态。
- **输入唤醒**：检测到空闲时间回落到阈值以下时，恢复发送当前状态帧并重置动画相位。休眠期间 DSH 状态变化只更新内部状态，不会主动唤醒键盘；用户回来输入后直接显示最新状态。
- **无探针兜底**：空闲探针缺失或返回 `null` 时，用“距上次状态变化的时间”代替；状态变化会触发唤醒。日志会给出空闲探针不可用的警告。
- **静止帧去重**：同一帧与 `lastFrame` 相同则不发送，活跃状态下最多每 `staticHoldMs`（默认 60 秒）补发一次作为保持；只有真正变化的动画帧才会按帧率发送。
- **电量降频**：默认电量轮询从 3 秒改为 60 秒，并且只在非休眠状态执行；轮询不再依附于“这一帧是否发送”。
- **快照扩展**：`screen` 快照新增 `sleeping`、`sleepingSince`、`idleMs`、`idleBlankMs`，便于界面和诊断读取。

```js
if (this.idleBlankMs > 0 && this._idleMs(tickStarted) >= this.idleBlankMs) {
  if (!this.sleeping) await this._enterSleep(this.session, tickStarted);
} else {
  if (this.sleeping) this._wake(tickStarted);
  await this._renderOnce(tickStarted);
}
```

### 2. `lib/idle-probe.js` 与 `vendor/idle-probe/IdleProbe.cs/.exe`（系统空闲检测）

- 新增 `SystemIdleProbe`：启动随包附带的小型 Windows 辅助程序，解析其 `READY` / `IDLE <ms>` 输出，并以最后一个采样外推当前空闲毫秒数（采样间隔 500 ms，3 秒无新样本视为失效）。
- 辅助程序通过 `GetLastInputInfo` 读取当前会话的键鼠空闲时间，不安装驱动、不读窗口内容、不记录按键；stdin 关闭时退出。
- 没有采用高频 PowerShell 或额外 npm 原生依赖，避免额外的启动/内存开销。
- 若辅助程序缺失、启动失败或异常退出，控制器会回退到安静状态计时并继续工作。

### 3. `lib/atk-yogo-screen.js`（恢复可靠性）

`stop()` 的恢复流程改为最多 3 次完整重试：

```js
for (let attempt = 1; attempt <= 3; attempt++) {
  try {
    await this._command(CMD.modeCommit);
    await this._writeConfig(this.originalConfig);
    const verified = await this._readConfig();
    if (!verified.equals(this.originalConfig)) throw new Error('ATK screen configuration did not read back after restore');
    lastError = undefined;
    break;
  } catch (error) {
    lastError = error;
    if (this.closed) break;
    this.lastHandshakeAt = 0;
    this.nextHandshakeAt = 0;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
}
```

重试仍失败才关闭句柄并抛出错误，尽量避免把屏幕留在自定义帧模式。

### 4. `index.js`（接线）

- 创建 `SystemIdleProbe`，指向包内的 `vendor/idle-probe/IdleProbe.exe`，交给 `ScreenController`；屏幕启用时随控制器启动/停止。
- 屏幕关闭时的快照补齐 `sleeping: false`、`idleMs: null` 等字段，保持结构一致。

### 5. `client.js`（状态显示）

- 中文：“已连接 · 省电休眠”；英文：“Connected · power saving”。
- 设置页连接状态在休眠时显示“点阵屏已连接 · 省电休眠中”/“Pixel screen connected · power saving”。
- 唤醒后自动恢复“已连接”文案，无需手动刷新。

### 6. 版本与文档

- `package.json`：版本从 `1.5.3` 更新为 `1.5.4`。
- `README.md`：更新安装文件名、电量刷新频率和省电休眠说明。
- `docs/PROTOCOL.md`：新增“省电与休眠”一节，并更新帧发送与恢复重试说明。
- `tests/compatibility.test.mjs`：版本断言更新为 `1.5.4`，新增空闲探针接线、休眠状态字段与客户端文案断言。
- `tests/protocol.test.mjs`：新增空闲熄屏/零 HID 写入/唤醒/恢复、静止帧去重、无探针兜底、恢复读回重试测试。
- `tests/idle-probe.test.mjs`：验证随包的空闲探针可启动、上报并正常停止。

## 三、技术路线

1. **诊断**：检查 `ScreenController` 渲染循环和实测 `framesSent`；每秒约 60 个 HID 写包加每 3 秒电量轮询，且无空闲停推逻辑，确认会持续刷新键盘空闲计时。
2. **系统空闲检测**：用 `GetLastInputInfo` 通过独立小助手读取键鼠空闲时间，避免让插件绑定 DSH 内部接口，也避免频繁启动 PowerShell。
3. **状态机**：活跃（按帧率渲染、去重）→ 空闲 180 秒（发送黑帧一次）→ 休眠（只读空闲时间，零 HID 写入）→ 用户输入（重新渲染当前状态）。整个状态机在现有 `_run` 循环内实现，不改 HID 协议和帧格式。
4. **降低活跃期流量**：静止帧不再重发；电量读取降到 60 秒一次。动画播放期间仍按用户的帧率设置工作。
5. **退出恢复兜底**：恢复流程改为最多 3 次 commit/write/verify，覆盖 2.4G 偶发读回不一致。
6. **可观测性**：快照增加休眠字段，客户端显示“省电休眠”；测试用假 HID 与假空闲探针验证“休眠时零写入”。

## 四、验证结果

- **自动化测试**：`node --test tests/*.test.mjs`，共 **34 项全部通过**。新增关键断言：
  - 空闲阈值达到后发送黑帧，随后 `fake.writes.length` 在一段时间内完全不变；
  - 输入恢复后重新发送变化帧且 HID 仍连接；
  - 帧内容不变时不重复写；
  - 恢复读回第一次不一致时会重试并最终恢复原始 64 字节配置。
- **真实空闲探针**：`IdleProbe.exe` 成功输出 `READY` 和递增的 `IDLE <ms>`，关闭 stdin 后正常退出。
- **真实键盘、可控空闲信号验证**（为了不受当时键鼠操作影响，使用真实 HID 但由测试脚本提供空闲值）：
  - 活跃阶段 `framesSent` 持续增长；
  - 模拟空闲超过阈值后发送 1 帧全黑，`framesSent` 连续约 4 秒保持不变（例如 `24 → 24 → …`），且没有 HID 写入；
  - 模拟输入恢复后 `framesSent` 重新增长（至 56）；
  - 停止后日志显示 `ATK YOGO 75 Pro screen configuration restored`，读回配置 `bytes 29..37 = 0,0,102,3,0,0,255,0,21`，`custom=false`。
- **关于真实空闲的说明**：测试期间用户键鼠操作持续刷新系统空闲时间，无法在 3 分钟内等到真实自动空闲，因此硬件休眠/唤醒用可控空闲值验证；真实 `GetLastInputInfo` 读数由独立探针测试和实机读数验证（曾读到 19 秒以上的连续增长）。
- **协议边界**：本插件不读取键盘固件内部的休眠标志；在停止所有 HID 流量后，键盘按自身约 15 分钟计时进入固件休眠。可通过点阵熄灭、`framesSent` 不再增长和 HID 静默观察插件侧已进入省电状态。
