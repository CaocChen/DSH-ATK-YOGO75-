# dsh-atk-yogo-75-pro 1.5.3 修复说明

- 安装包：`dsh-atk-yogo-75-pro-1.5.3.tgz`
- 基线版本：1.5.2
- 适用环境：Windows x64，DSH `^0.4.0-rc.1`
- 更新日期：2026-12-28

## 一、问题与原因

**现象**：切换 DSH 对话时，输入框下方插件条里的连接状态会短暂跳成“正在连接…”。

**原因**：

- `conversation.composer.dock` 槽位按会话（session）作用域渲染；切换对话时，DSH 会重新挂载该槽位里的 Yogo 插件条组件。
- 插件条组件原先用 `useState(null)` 初始化 `host`。每次重新挂载后 `host` 都先变成 `null`，此时渲染逻辑走 `!host ? tr('hardware.loading')` 分支，从而显示“正在连接…”。
- 组件随后发出的 `/api/atk-yogo-75-pro/state` 请求很快返回，状态才恢复正常，因此表现为一次短暂的状态闪烁。
- Host 端的连接状态和点阵/电量数据本身没有断开。

## 二、改动位置与代码

### 1. `client.js`

改动位置：客户端插件工厂作用域、`createPanel()` 与 `createSettingsPanel()`（约 1086–1100、1178、1523、1936、1991 行）。

在插件工厂作用域增加跨组件实例共享的最后一次 Host 快照：

```js
// Composer slots can be remounted when switching Sessions. Keep the last
// host snapshot at plugin scope so a remount does not briefly show the
// initial "Connecting…" state.
let lastHostSnapshot = null;
```

插件条的 Host 状态改为从缓存初始化，而不是固定为 `null`：

```js
const [host, setHost] = useState(() => lastHostSnapshot);
```

在取得新状态时同步更新缓存，保证缓存始终是最近一次成功的 Host 快照：

```js
// 轮询 /api/atk-yogo-75-pro/state 成功后
lastHostSnapshot = value;
setHost(value);
setHostDown(false);

// POST /ptt 或 /client-state 返回 data.state 后
lastHostSnapshot = data.state;
hostRef.current = data.state;
```

设置页的 Host 状态也复用同一缓存，避免设置页挂载时出现同样的短暂“正在连接…”状态：

```js
const [host, setHost] = useState(() => lastHostSnapshot);
```

### 2. 版本与测试

- `package.json`：`version` 从 `1.5.2` 更新为 `1.5.3`。
- `README.md`：下载文件名更新为 `dsh-atk-yogo-75-pro-1.5.3.tgz`。
- `tests/compatibility.test.mjs`：
  - 版本断言更新为 `1.5.3`；
  - 新增回归测试断言客户端存在 `lastHostSnapshot`，两处 `useState(() => lastHostSnapshot)` 初始化，以及轮询和 POST 成功后对缓存的更新。

## 三、技术路线

1. **定位渲染链路**：插件条状态文本由 `statusText` 决定；`hostDown && !host` → “驱动桥接不可用”，`!host` → “正在连接…”，有 `host` 后才进入“已连接 / 未检测到键盘 / 点阵已关闭”判断。
2. **确认重挂载行为**：DSH 0.4 的 `conversation.composer.dock` 是 session 作用域槽位，切换会话会重新挂载 occupant；组件局部状态不会被保留。
3. **选择最小修复**：Host 的 `/state` 本来就是全局状态（不是按会话区分），因此把最近一次成功的 Host 快照缓存到插件工厂作用域（模块级闭包），在重新挂载时作为 `useState` 的初始值复用。
4. **保持数据新鲜**：组件挂载后的 `pollLoop()` 仍会立即请求 `/state`，之后按约 900ms 间隔刷新；缓存只用于消除首帧闪烁，不代替真实状态同步。若 Host 真的不可用，第一次请求失败后仍会按原逻辑显示错误指示。
5. **首次加载语义不变**：页面重新加载或插件首次加载、尚未拿到任何 Host 快照时，仍会显示一次“正在连接…”，但之后在对话间切换不会再重复闪烁。
6. **兼容性不变**：Host、HID 点阵、心跳重试、电量读取和 DSH 0.4 的 `remote:speech` 注入均未改动。

## 四、验证结果

- 自动化测试：`tests/*.test.mjs` 共 **28 项全部通过**（原有 27 项 + 1 项重挂载缓存回归测试）。
- 安装结果：本地安装版本 `1.5.3`，`engines.dsh` 仍为 `^0.4.0-rc.1`；profile 依赖和 lockfile 已更新到 `D:/project/dsh-yogo75/dsh-atk-yogo-75-pro-1.5.3.tgz`。
- Host 运行验证：DSH 0.4.0-rc.1 下 `/api/atk-yogo-75-pro/state` 返回 HTTP 200，`screen.connected: true`、`screen.error: null`，点阵帧持续发送，电量读取正常；`/settings` 可编辑。
- Client 注册验证：`conversation.composer.dock` 中 `atk-yogo-75-pro` occupant 为 `active: true`。
- 说明：该问题只在真实切换会话时出现；代码层已通过回归断言覆盖缓存初始化与更新路径，界面可见效果需在刷新 DSH 页面后切换一次会话确认。
